from __future__ import annotations

import re
from typing import Any

import pytest

from app.agent import MAX_CARDS, run_agent
from app.llm import LlmError, TextDelta, ToolCall, TurnEnd
from app.mcp_client import McpAuthError, ToolOutcome, ToolSpec
from app.settings import Settings
from app.titles import KNOWN_TOOLS, title_for

GREEK = re.compile(r"[Ͱ-Ͽἀ-῿]")


class FakeLlm:
    """Replays scripted turns and records what the loop sent."""

    def __init__(self, turns: list[list[Any] | Exception]) -> None:
        self._turns = list(turns)
        self.calls: list[dict[str, Any]] = []

    async def stream_turn(self, *, system, messages, tools, max_tokens):
        self.calls.append({"system": system, "messages": list(messages), "tools": tools, "max_tokens": max_tokens})
        turn = self._turns.pop(0)
        if isinstance(turn, Exception):
            raise turn
        for ev in turn:
            yield ev


class FakeSession:
    def __init__(self, outcomes: dict[str, ToolOutcome | Exception] | None = None) -> None:
        self.outcomes = outcomes or {}
        self.called: list[tuple[str, dict]] = []

    async def list_tools(self) -> list[ToolSpec]:
        return [
            ToolSpec("my_projects", "List my projects", {"type": "object", "properties": {}}),
            ToolSpec("list_notifications", "Notifications", {"type": "object", "properties": {}}),
            ToolSpec("decide_application", "Accept or reject", {"type": "object", "properties": {}}),
            ToolSpec("set_user_approval", "Approve a user", {"type": "object", "properties": {}}),
            ToolSpec("apply_to_project", "Apply", {"type": "object", "properties": {}}),
            ToolSpec("future_tool", "Not classified", {"type": "object", "properties": {}}),
        ]

    async def call_tool(self, name: str, args: dict) -> ToolOutcome:
        self.called.append((name, args))
        out = self.outcomes.get(name, ToolOutcome(True, "ok"))
        if isinstance(out, Exception):
            raise out
        return out


def settings(**kw) -> Settings:
    return Settings(anthropic_api_key="sk-test", mcp_url="http://mcp", **kw)  # type: ignore[arg-type]


def end(text_blocks: list[Any], calls: list[ToolCall] | None = None, stop="end_turn", i=10, o=5):
    return TurnEnd(
        content=text_blocks,
        tool_calls=calls or [],
        stop_reason="tool_use" if calls else stop,
        input_tokens=i,
        output_tokens=o,
    )


async def collect(gen) -> list[dict]:
    return [{"event": e.event, "data": e.data} async for e in gen]


def kinds(events: list[dict]) -> list[str]:
    return [e["event"] for e in events]


async def test_plain_answer_streams_text_then_done():
    llm = FakeLlm([[TextDelta("Γεια "), TextDelta("σου"), end([{"type": "text", "text": "Γεια σου"}])]])
    events = await collect(
        run_agent(
            [{"role": "user", "content": "γεια"}], FakeSession(), "CLIENT", llm, settings(), user="u", propose=None
        )
    )
    assert kinds(events) == ["text", "text", "done"]
    assert "".join(e["data"]["delta"] for e in events if e["event"] == "text") == "Γεια σου"
    assert events[-1]["data"] == {"input_tokens": 10, "output_tokens": 5, "steps": 1}
    # the model is told the role and receives the MCP tools in Anthropic shape
    assert "client" in llm.calls[0]["system"].lower()
    assert [t["name"] for t in llm.calls[0]["tools"]] == ["my_projects", "list_notifications", "decide_application"]
    assert set(llm.calls[0]["tools"][0]) == {"name", "description", "input_schema"}
    assert llm.calls[0]["max_tokens"] == settings().max_output_tokens


async def test_tool_call_emits_start_result_then_continues():
    call = ToolCall("tu_1", "my_projects", {})
    llm = FakeLlm(
        [
            [end([{"type": "tool_use", "id": "tu_1", "name": "my_projects", "input": {}}], [call])],
            [TextDelta("Έχεις 2 projects."), end([{"type": "text", "text": "Έχεις 2 projects."}], i=20, o=7)],
        ]
    )
    session = FakeSession({"my_projects": ToolOutcome(True, '[{"id":1},{"id":2}]')})
    events = await collect(
        run_agent(
            [{"role": "user", "content": "projects;"}], session, "CLIENT", llm, settings(), user="u", propose=None
        )
    )
    assert kinds(events) == ["tool_start", "tool_result", "text", "done"]
    start, result = events[0]["data"], events[1]["data"]
    assert start["id"] == "tu_1" and start["name"] == "my_projects" and GREEK.search(start["title"])
    assert result["id"] == "tu_1" and result["status"] == "ok" and result["summary"]
    assert session.called == [("my_projects", {})]
    assert events[-1]["data"] == {"input_tokens": 30, "output_tokens": 12, "steps": 2}
    # second request carries the assistant turn and one user turn with the tool_result
    second = llm.calls[1]["messages"]
    assert second[-2]["role"] == "assistant"
    assert second[-1]["role"] == "user"
    block = second[-1]["content"][0]
    assert block["type"] == "tool_result" and block["tool_use_id"] == "tu_1"
    assert "is_error" not in block or block["is_error"] is False


async def test_parallel_tool_calls_return_results_in_one_user_message():
    calls = [ToolCall("a", "my_projects", {}), ToolCall("b", "my_projects", {})]
    llm = FakeLlm([[end([], calls)], [end([{"type": "text", "text": "ok"}])]])
    events = await collect(
        run_agent([{"role": "user", "content": "x"}], FakeSession(), "CLIENT", llm, settings(), user="u", propose=None)
    )
    assert kinds(events) == ["tool_start", "tool_result", "tool_start", "tool_result", "done"]
    results = llm.calls[1]["messages"][-1]["content"]
    assert [r["tool_use_id"] for r in results] == ["a", "b"]


async def test_tool_error_emits_error_status_and_model_recovers():
    call = ToolCall("tu_9", "list_notifications", {})
    llm = FakeLlm(
        [
            [end([], [call])],
            [TextDelta("Δεν τα κατάφερα."), end([{"type": "text", "text": "Δεν τα κατάφερα."}])],
        ]
    )
    session = FakeSession({"list_notifications": ToolOutcome(False, "Το εργαλείο απέτυχε.")})
    events = await collect(
        run_agent([{"role": "user", "content": "x"}], session, "CLIENT", llm, settings(), user="u", propose=None)
    )
    assert kinds(events) == ["tool_start", "tool_result", "text", "done"]
    assert events[1]["data"]["status"] == "error"
    fed_back = llm.calls[1]["messages"][-1]["content"][0]
    assert fed_back["is_error"] is True and "απέτυχε" in fed_back["content"]


async def test_step_limit_emits_error_max_steps():
    call = lambda n: ToolCall(f"t{n}", "my_projects", {})
    llm = FakeLlm([[end([], [call(i)])] for i in range(3)])
    events = await collect(
        run_agent(
            [{"role": "user", "content": "x"}],
            FakeSession(),
            "CLIENT",
            llm,
            settings(max_steps=3),
            user="u",
            propose=None,
        )
    )
    assert kinds(events)[-1] == "error"
    assert events[-1]["data"]["code"] == "max_steps"
    assert GREEK.search(events[-1]["data"]["message"])
    assert len(llm.calls) == 3
    assert "done" not in kinds(events)


async def test_unauthorized_tool_call_ends_with_unauthorized_error():
    llm = FakeLlm([[end([], [ToolCall("t", "my_projects", {})])]])
    session = FakeSession({"my_projects": McpAuthError("token rejected")})
    events = await collect(
        run_agent([{"role": "user", "content": "x"}], session, "CLIENT", llm, settings(), user="u", propose=None)
    )
    assert kinds(events) == ["tool_start", "error"]
    assert events[-1]["data"]["code"] == "unauthorized"
    assert len(llm.calls) == 1


async def test_huge_tool_result_is_truncated_before_reaching_the_model():
    llm = FakeLlm([[end([], [ToolCall("t", "my_projects", {})])], [end([{"type": "text", "text": "ok"}])]])
    session = FakeSession({"my_projects": ToolOutcome(True, "x" * 100_000)})
    await collect(
        run_agent([{"role": "user", "content": "x"}], session, "CLIENT", llm, settings(), user="u", propose=None)
    )
    fed = llm.calls[1]["messages"][-1]["content"][0]["content"]
    assert len(fed) < 20_000


@pytest.mark.parametrize(
    ("exc_code", "expected"),
    [("llm_rate_limited", "llm_rate_limited"), ("llm_unavailable", "llm_unavailable")],
)
async def test_llm_failure_becomes_greek_error_event(exc_code, expected):
    llm = FakeLlm([LlmError(exc_code)])
    events = await collect(
        run_agent([{"role": "user", "content": "x"}], FakeSession(), "CLIENT", llm, settings(), user="u", propose=None)
    )
    assert kinds(events) == ["error"]
    assert events[0]["data"]["code"] == expected
    assert GREEK.search(events[0]["data"]["message"])


async def test_refusal_and_truncated_tool_call_are_errors_not_tool_runs():
    refused = FakeLlm([[end([], stop="refusal")]])
    ev = await collect(
        run_agent(
            [{"role": "user", "content": "x"}], FakeSession(), "CLIENT", refused, settings(), user="u", propose=None
        )
    )
    assert kinds(ev) == ["error"] and ev[0]["data"]["code"] == "refused"

    session = FakeSession()
    cut = TurnEnd([], [ToolCall("t", "my_projects", {})], "max_tokens", 1, 1)
    ev = await collect(
        run_agent(
            [{"role": "user", "content": "x"}], session, "CLIENT", FakeLlm([[cut]]), settings(), user="u", propose=None
        )
    )
    assert kinds(ev) == ["error"] and ev[0]["data"]["code"] == "truncated"
    assert session.called == []


def test_title_is_greek_for_every_known_tool():
    assert len(KNOWN_TOOLS) == 31
    for name in KNOWN_TOOLS:
        assert GREEK.search(title_for(name)), name
    assert GREEK.search(title_for("some_future_tool"))


# ---- safety: role scoping, confirmation, injection ----

import logging

from tests.fake_memory import Proposals


def tool_names(llm: FakeLlm) -> list[str]:
    return [t["name"] for t in llm.calls[0]["tools"]]


@pytest.mark.parametrize(
    ("role", "expected"),
    [
        ("CLIENT", ["my_projects", "list_notifications", "decide_application"]),
        ("FREELANCER", ["list_notifications", "apply_to_project"]),
        ("ADMIN", ["list_notifications", "set_user_approval"]),
    ],
)
async def test_model_never_receives_other_roles_tools(role, expected):
    llm = FakeLlm([[end([{"type": "text", "text": "ok"}])]])
    await collect(
        run_agent([{"role": "user", "content": "x"}], FakeSession(), role, llm, settings(), user="u", propose=None)
    )
    assert tool_names(llm) == expected
    assert "future_tool" not in tool_names(llm)


async def test_disallowed_tool_call_is_refused_and_audited(caplog):
    call = ToolCall("t", "set_user_approval", {"username": "bob"})
    llm = FakeLlm([[end([], [call])], [end([{"type": "text", "text": "ok"}])]])
    session = FakeSession()
    with caplog.at_level(logging.INFO, logger="ergohub.assistant.audit"):
        events = await collect(
            run_agent(
                [{"role": "user", "content": "x"}],
                session,
                "CLIENT",
                llm,
                settings(),
                user="alice",
                propose=Proposals(),
            )
        )
    assert session.called == []
    assert "confirm" not in kinds(events)
    fed = llm.calls[1]["messages"][-1]["content"][0]
    assert fed["is_error"] is True and "tool_not_allowed" in fed["content"]
    assert "user=alice tool=set_user_approval status=refused" in caplog.text


@pytest.mark.parametrize("tool", ["set_user_approval", "decide_application", "future_tool"])
async def test_freelancer_cannot_trigger_admin_or_client_write(tool):
    llm = FakeLlm([[end([], [ToolCall("t", tool, {})])], [end([])]])
    proposals, session = Proposals(), FakeSession()
    events = await collect(
        run_agent(
            [{"role": "user", "content": "x"}], session, "FREELANCER", llm, settings(), user="fred", propose=proposals
        )
    )
    assert session.called == [] and "confirm" not in kinds(events)


async def test_write_tool_emits_confirm_and_does_not_execute():
    call = ToolCall("tu_w", "decide_application", {"application_id": 7, "accept": True})
    llm = FakeLlm([[end([], [call])], [TextDelta("Περιμένω."), end([{"type": "text", "text": "Περιμένω."}])]])
    proposals, session = Proposals(), FakeSession()
    events = await collect(
        run_agent(
            [{"role": "user", "content": "δέξου"}], session, "CLIENT", llm, settings(), user="alice", propose=proposals
        )
    )
    assert kinds(events) == ["confirm", "text", "done"]
    data = events[0]["data"]
    assert data["tool"] == "decide_application" and GREEK.search(data["title"])
    assert data["params"] == [{"label": "Κωδικός αίτησης", "value": "7"}, {"label": "accept", "value": "Ναι"}]
    assert data["id"] == proposals.records[0].id and data["expires_at"] == proposals.records[0].expires_at
    assert session.called == []
    assert proposals.created == [("decide_application", {"application_id": 7, "accept": True}, "tu_w")]
    fed = llm.calls[1]["messages"][-1]["content"][0]
    assert fed["tool_use_id"] == "tu_w" and not fed.get("is_error")
    assert "επιβεβαίωση" in fed["content"]


async def test_two_write_calls_in_one_turn_make_two_distinct_confirms():
    calls = [
        ToolCall("a", "decide_application", {"application_id": 1}),
        ToolCall("b", "decide_application", {"application_id": 1}),
    ]
    llm = FakeLlm([[end([], calls)], [end([{"type": "text", "text": "ok"}])]])
    events = await collect(
        run_agent(
            [{"role": "user", "content": "x"}],
            FakeSession(),
            "CLIENT",
            llm,
            settings(),
            user="alice",
            propose=Proposals(),
        )
    )
    ids = [e["data"]["id"] for e in events if e["event"] == "confirm"]
    assert len(ids) == 2 and ids[0] != ids[1]


async def test_cards_per_answer_are_capped():
    calls = [ToolCall(f"t{i}", "decide_application", {"application_id": i}) for i in range(5)]
    llm = FakeLlm([[end([], calls)], [end([{"type": "text", "text": "ok"}])]])
    events = await collect(
        run_agent(
            [{"role": "user", "content": "x"}],
            FakeSession(),
            "CLIENT",
            llm,
            settings(),
            user="alice",
            propose=Proposals(),
        )
    )
    assert kinds(events).count("confirm") == MAX_CARDS
    fed = llm.calls[1]["messages"][-1]["content"]
    assert [r.get("is_error") for r in fed] == [None] * MAX_CARDS + [True] * 2
    assert "too_many_actions" in fed[-1]["content"]


async def test_write_tool_without_a_proposer_is_never_executed():
    llm = FakeLlm([[end([], [ToolCall("t", "decide_application", {})])], [end([])]])
    session = FakeSession()
    await collect(
        run_agent([{"role": "user", "content": "x"}], session, "CLIENT", llm, settings(), user="u", propose=None)
    )
    assert session.called == []


async def test_write_params_are_shown_in_full_or_the_action_is_refused():
    from app.agent import PARAM_DISPLAY_CHARS

    long_ok = "α" * PARAM_DISPLAY_CHARS
    too_long = "α" * (PARAM_DISPLAY_CHARS + 1)
    calls = [
        ToolCall("a", "apply_to_project", {"cover_letter": long_ok}),
        ToolCall("b", "apply_to_project", {"cover_letter": too_long}),
    ]
    llm = FakeLlm([[end([], calls)], [end([{"type": "text", "text": "ok"}])]])
    proposals = Proposals()
    events = await collect(
        run_agent(
            [{"role": "user", "content": "x"}],
            FakeSession(),
            "FREELANCER",
            llm,
            settings(),
            user="fred",
            propose=proposals,
        )
    )
    confirms = [e for e in events if e["event"] == "confirm"]
    assert len(confirms) == 1 and confirms[0]["data"]["params"] == [
        {"label": "Συνοδευτική επιστολή", "value": long_ok}
    ]  # no truncation
    fed = llm.calls[1]["messages"][-1]["content"]
    assert fed[1]["is_error"] is True and "params_too_long" in fed[1]["content"]


async def test_tool_result_carries_entities():
    call = ToolCall("tu_9", "my_projects", {})
    llm = FakeLlm(
        [
            [end([{"type": "tool_use", "id": "tu_9", "name": "my_projects", "input": {}}], [call])],
            [end([{"type": "text", "text": "ok"}])],
        ]
    )
    data = [{"id": 5, "title": "Site", "budget": 100, "status": "OPEN"}]
    session = FakeSession({"my_projects": ToolOutcome(True, "[]", data)})
    events = await collect(
        run_agent([{"role": "user", "content": "x"}], session, "CLIENT", llm, settings(), user="u", propose=None)
    )
    result = next(e for e in events if e["event"] == "tool_result")["data"]
    assert result["entities"] == [{"kind": "project", "id": 5, "label": "Site"}]


def test_card_shows_euro_and_greek_decision():
    from app.agent import describe_params
    from app.titles import card_title_for

    assert describe_params({"budget": 40}) == [{"label": "Προϋπολογισμός", "value": "40 €"}]
    assert describe_params({"budget": 40.5})[0]["value"] == "40.5 €"
    assert describe_params({"budget": 40.0})[0]["value"] == "40 €"
    assert describe_params({"budget": 1234567})[0]["value"] == "1234567 €"
    assert describe_params({"budget": 1234567.89})[0]["value"] == "1234567.89 €"
    assert describe_params({"decision": "approve"})[0]["value"] == "Έγκριση"
    assert describe_params({"decision": "reject"})[0]["value"] == "Απόρριψη"
    assert card_title_for("post_project") == "Δημοσίευση project"
    assert not card_title_for("post_project").endswith("…")


def test_card_shows_report_status_in_greek():
    from app.agent import describe_params

    shown = {s: describe_params({"status": s})[0]["value"] for s in ("PENDING", "IN_REVIEW", "RESOLVED", "DISMISSED")}
    assert shown == {
        "PENDING": "Σε αναμονή",
        "IN_REVIEW": "Υπό εξέταση",
        "RESOLVED": "Επιλύθηκε",
        "DISMISSED": "Απορρίφθηκε",
    }


def test_card_shows_the_deadline_as_a_greek_date():
    from app.agent import describe_params

    assert describe_params({"deadline": "2027-01-31"}) == [{"label": "Προθεσμία", "value": "31 Ιανουαρίου 2027"}]
    assert describe_params({"deadline": "2027-02-30"})[0]["value"] == "2027-02-30"
    assert describe_params({"deadline": "20270131"})[0]["value"] == "20270131"
