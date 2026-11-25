from __future__ import annotations

import re
from typing import Any

import pytest

from app.agent import run_agent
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
        self.calls.append(
            {"system": system, "messages": list(messages), "tools": tools, "max_tokens": max_tokens}
        )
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
            ToolSpec("boom", "Always fails", {"type": "object", "properties": {}}),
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
        run_agent([{"role": "user", "content": "γεια"}], FakeSession(), "CLIENT", llm, settings())
    )
    assert kinds(events) == ["text", "text", "done"]
    assert "".join(e["data"]["delta"] for e in events if e["event"] == "text") == "Γεια σου"
    assert events[-1]["data"] == {"input_tokens": 10, "output_tokens": 5, "steps": 1}
    # the model is told the role and receives the MCP tools in Anthropic shape
    assert "client" in llm.calls[0]["system"].lower()
    assert [t["name"] for t in llm.calls[0]["tools"]] == ["my_projects", "boom"]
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
        run_agent([{"role": "user", "content": "projects;"}], session, "CLIENT", llm, settings())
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
        run_agent([{"role": "user", "content": "x"}], FakeSession(), "CLIENT", llm, settings())
    )
    assert kinds(events) == ["tool_start", "tool_result", "tool_start", "tool_result", "done"]
    results = llm.calls[1]["messages"][-1]["content"]
    assert [r["tool_use_id"] for r in results] == ["a", "b"]


async def test_tool_error_emits_error_status_and_model_recovers():
    call = ToolCall("tu_9", "boom", {})
    llm = FakeLlm(
        [
            [end([], [call])],
            [TextDelta("Δεν τα κατάφερα."), end([{"type": "text", "text": "Δεν τα κατάφερα."}])],
        ]
    )
    session = FakeSession({"boom": ToolOutcome(False, "Το εργαλείο απέτυχε.")})
    events = await collect(
        run_agent([{"role": "user", "content": "x"}], session, "CLIENT", llm, settings())
    )
    assert kinds(events) == ["tool_start", "tool_result", "text", "done"]
    assert events[1]["data"]["status"] == "error"
    fed_back = llm.calls[1]["messages"][-1]["content"][0]
    assert fed_back["is_error"] is True and "απέτυχε" in fed_back["content"]


async def test_step_limit_emits_error_max_steps():
    call = lambda n: ToolCall(f"t{n}", "my_projects", {})  # noqa: E731
    llm = FakeLlm([[end([], [call(i)])] for i in range(3)])
    events = await collect(
        run_agent([{"role": "user", "content": "x"}], FakeSession(), "CLIENT", llm, settings(max_steps=3))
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
        run_agent([{"role": "user", "content": "x"}], session, "CLIENT", llm, settings())
    )
    assert kinds(events) == ["tool_start", "error"]
    assert events[-1]["data"]["code"] == "unauthorized"
    assert len(llm.calls) == 1


async def test_huge_tool_result_is_truncated_before_reaching_the_model():
    llm = FakeLlm([[end([], [ToolCall("t", "my_projects", {})])], [end([{"type": "text", "text": "ok"}])]])
    session = FakeSession({"my_projects": ToolOutcome(True, "x" * 100_000)})
    await collect(run_agent([{"role": "user", "content": "x"}], session, "CLIENT", llm, settings()))
    fed = llm.calls[1]["messages"][-1]["content"][0]["content"]
    assert len(fed) < 20_000


@pytest.mark.parametrize(
    ("exc_code", "expected"),
    [("llm_rate_limited", "llm_rate_limited"), ("llm_unavailable", "llm_unavailable")],
)
async def test_llm_failure_becomes_greek_error_event(exc_code, expected):
    llm = FakeLlm([LlmError(exc_code)])
    events = await collect(
        run_agent([{"role": "user", "content": "x"}], FakeSession(), "CLIENT", llm, settings())
    )
    assert kinds(events) == ["error"]
    assert events[0]["data"]["code"] == expected
    assert GREEK.search(events[0]["data"]["message"])


async def test_refusal_and_truncated_tool_call_are_errors_not_tool_runs():
    refused = FakeLlm([[end([], stop="refusal")]])
    ev = await collect(run_agent([{"role": "user", "content": "x"}], FakeSession(), "CLIENT", refused, settings()))
    assert kinds(ev) == ["error"] and ev[0]["data"]["code"] == "refused"

    session = FakeSession()
    cut = TurnEnd([], [ToolCall("t", "my_projects", {})], "max_tokens", 1, 1)
    ev = await collect(run_agent([{"role": "user", "content": "x"}], session, "CLIENT", FakeLlm([[cut]]), settings()))
    assert kinds(ev) == ["error"] and ev[0]["data"]["code"] == "truncated"
    assert session.called == []


def test_title_is_greek_for_every_known_tool():
    assert len(KNOWN_TOOLS) == 27
    for name in KNOWN_TOOLS:
        assert GREEK.search(title_for(name)), name
    assert GREEK.search(title_for("some_future_tool"))
