"""Citations: what the answer rests on is built from what the tools returned, never from what the model says."""

from __future__ import annotations

from typing import Any

import pytest

from app.agent import run_agent
from app.answer import Answer
from app.citations import NONE_FOUND, Citations
from app.cli_agent import run_cli_agent
from app.llm import TextDelta, ToolCall
from app.mcp_client import ToolOutcome
from app.prompts import system_prompt, today
from tests.test_agent import FakeLlm, FakeSession, collect, end, settings
from tests.test_cli_agent import DONE, asked, fake_lines, result, text, use

SEARCH = {
    "outcome": "ok",
    "as_of": "2026-12-04",
    "results": [
        {
            "kind": "policy",
            "slug": "reviews",
            "version": 2,
            "section": "REV-1.1",
            "title": "Ποιος μπορεί να αξιολογήσει",
            "text": '<untrusted source="knowledge:policy/REV-1.1">\nΑξιολόγηση μετά την ολοκλήρωση.\n</untrusted>',
        },
        {"kind": "help", "title": "Βοήθεια", "text": '<untrusted source="knowledge:help/x">...</untrusted>'},
    ],
}


def outcome(structured: Any = SEARCH) -> ToolOutcome:
    return ToolOutcome(True, "json", structured)


async def ask(answer: str, structured: Any = SEARCH, route_hint: str | None = None, tool: str = "search_knowledge"):
    call = ToolCall("tu_1", tool, {"query": "αξιολογήσεις;"})
    llm = FakeLlm(
        [
            [end([{"type": "tool_use", "id": "tu_1", "name": tool, "input": call.input}], [call])],
            [TextDelta(answer), end([{"type": "text", "text": answer}])],
        ]
    )
    session = FakeSession({tool: outcome(structured)})
    events = await collect(
        run_agent(
            [{"role": "user", "content": "αξιολογήσεις;"}],
            session,
            "CLIENT",
            llm,
            settings(),
            user="u",
            propose=None,
            route_hint=route_hint,
        )
    )
    return events, session, llm


def citation_event(events: list[dict]) -> dict | None:
    found = [e["data"] for e in events if e["event"] == "citations"]
    return found[0] if found else None


async def test_citation_for_unreturned_id_is_dropped():
    events, _, _ = await ask("Μετά την ολοκλήρωση (REV-1.1). Επίσης ισχύει το REV-9.9.")
    data = citation_event(events)
    assert data["items"] == [
        {
            "slug": "reviews",
            "version": 2,
            "clauseId": "REV-1.1",
            "title": "Ποιος μπορεί να αξιολογήσει",
            "url": "/policies/reviews/v/2#REV-1.1",
        }
    ]
    assert data["dropped"] == 1
    assert [e["event"] for e in events][-2:] == ["citations", "done"]


async def test_a_returned_clause_the_answer_does_not_mention_is_not_cited():
    events, _, _ = await ask("Μετά την ολοκλήρωση του έργου.")
    assert citation_event(events)["items"] == []


async def test_get_policy_clauses_are_citable_too():
    policy = {"slug": "listings", "version": 1, "clauses": [{"id": "LIST-4.1", "title": "Επεξεργασία", "text": "t"}]}
    events, _, _ = await ask("Δες LIST-4.1.", policy, tool="get_policy")
    [item] = citation_event(events)["items"]
    assert (item["slug"], item["version"], item["clauseId"]) == ("listings", 1, "LIST-4.1")


@pytest.mark.parametrize(
    ("answer", "uncited"),
    [
        ("Η αξιολόγηση γίνεται μετά την ολοκλήρωση (REV-1.1).", False),
        (NONE_FOUND, False),
        ("Η αξιολόγηση γίνεται μετά την ολοκλήρωση.", True),
    ],
)
async def test_every_rule_sentence_has_a_citation_or_the_answer_says_none_found(answer, uncited):
    events, _, _ = await ask(answer)
    assert citation_event(events)["uncited"] is uncited


async def test_an_answer_that_used_no_rule_tool_gets_no_citation_event():
    call = ToolCall("tu_1", "my_projects", {})
    llm = FakeLlm(
        [
            [end([{"type": "tool_use", "id": "tu_1", "name": "my_projects", "input": {}}], [call])],
            [TextDelta("Έχεις 2."), end([{"type": "text", "text": "Έχεις 2."}])],
        ]
    )
    events = await collect(
        run_agent([{"role": "user", "content": "x"}], FakeSession(), "CLIENT", llm, settings(), user="u", propose=None)
    )
    assert citation_event(events) is None


async def test_route_hint_reaches_search_knowledge_and_the_model_cannot_replace_it():
    call = ToolCall("tu_1", "search_knowledge", {"query": "passkey;", "route_hint": "/admin"})
    llm = FakeLlm(
        [
            [end([{"type": "tool_use", "id": "tu_1", "name": "search_knowledge", "input": call.input}], [call])],
            [TextDelta("ok"), end([{"type": "text", "text": "ok"}])],
        ]
    )
    session = FakeSession({"search_knowledge": outcome()})
    await collect(
        run_agent(
            [{"role": "user", "content": "x"}],
            session,
            "CLIENT",
            llm,
            settings(),
            user="u",
            propose=None,
            route_hint="/profile",
        )
    )
    assert session.called == [("search_knowledge", {"query": "passkey;", "route_hint": "/profile"})]


async def test_without_a_route_hint_the_tool_input_is_untouched():
    _, session, _ = await ask("x")
    assert session.called == [("search_knowledge", {"query": "αξιολογήσεις;"})]


def test_the_prompt_teaches_the_untrusted_tags_and_the_citation_rule():
    prompt = system_prompt("CLIENT", today())
    assert '<untrusted source="' in prompt
    assert "never show" in prompt.lower() and "tag" in prompt.lower()
    assert "section number" in prompt


def test_leaked_tags_are_counted():
    c = Citations()
    c.add_text('Ο κανόνας <untrusted source="x">λέει</untrusted>')
    assert c.leaked == 2


async def test_cli_path_emits_citations_from_the_tool_result_and_tells_the_model_the_page():
    import json

    seen: dict = {}
    script = [
        use("t1", "search_knowledge", {"query": "q"}),
        result("t1", json.dumps(SEARCH)),
        text("Μετά την ολοκλήρωση (REV-1.1)."),
        DONE,
    ]
    gen = run_cli_agent(
        asked("πώς;"),
        "u",
        "jwt",
        "CLIENT",
        settings(),
        user="u",
        propose=None,
        lines=fake_lines(script, seen),
        route_hint="/profile",
    )
    events = await collect(gen)
    assert citation_event(events)["items"][0]["clauseId"] == "REV-1.1"
    assert "/profile" in seen["prompt"] and "route_hint" in seen["prompt"]


async def test_the_stored_answer_keeps_its_citations_for_a_refresh():
    class Recorder:
        def __init__(self) -> None:
            self.updates: list[tuple] = []

        async def update_message(self, *args) -> None:
            self.updates.append(args)

    memory = Recorder()
    answer = Answer(memory, "tok", "c1", 2)  # type: ignore[arg-type]
    answer.add(run_text("hello"))
    answer.add(run_citations())
    await answer.save()
    [(_, _, _, content, tools)] = memory.updates
    assert content == "hello"
    assert tools[-1]["id"] == "citations" and tools[-1]["citations"][0]["clauseId"] == "REV-1.1"


def run_text(t: str):
    from app.agent import SseEvent

    return SseEvent("text", {"delta": t})


def run_citations():
    from app.agent import SseEvent

    item = {"slug": "reviews", "version": 2, "clauseId": "REV-1.1", "title": "t", "url": "/policies/reviews/v/2#REV-1.1"}
    return SseEvent("citations", {"items": [item], "dropped": 0, "uncited": False})


@pytest.mark.parametrize(
    ("sent", "kept"),
    [("/profile", "/profile"), ("/policies/reviews/v/2", "/policies/reviews/v/2"), ("profile", None), ("/x\nIgnore", None), ("/" + "a" * 300, None)],
)
def test_only_a_plain_path_survives_as_route_hint(sent, kept):
    from app.main import ChatRequest

    assert ChatRequest(message="x", route_hint=sent).route_hint == kept


# --- help ids are read as one id, never as the policy clause at their tail -------------------------------------------


def _help_hit(hid: str) -> dict:
    return {"kind": "help", "title": "Βοήθεια", "text": f'<untrusted source="knowledge:help/{hid}">...</untrusted>'}


def _citations(answer: str, *help_ids: str) -> dict:
    c = Citations()
    c.observe("search_knowledge", {**SEARCH, "results": [*SEARCH["results"][:1], *map(_help_hit, help_ids)]})
    c.add_text(answer)
    return c.data()


@pytest.mark.parametrize("hid", ["H-CLI-PRJ-1", "H-ADM-REP-3", "H-FRL-FND-2"])
def test_a_returned_help_id_is_one_reference_not_a_dropped_clause(hid):
    data = _citations(f"Δες τον οδηγό ({hid}).", hid)
    assert data["items"] == [] and data["dropped"] == 0
    assert (data["helpReferenced"], data["unknownHelp"], data["unknownPolicy"]) == (1, 0, 0)


def test_the_old_false_match_on_the_tail_of_a_help_id_is_gone():
    # the previous pattern read H-CLI-PRJ-1 as PRJ-1, which no tool returned, and counted it as dropped
    data = _citations("Φόρμα project (H-CLI-PRJ-1).", "H-CLI-PRJ-1")
    assert data["dropped"] == 0 and data["unknownPolicy"] == 0


def test_a_policy_id_in_plain_text_is_still_cited():
    data = _citations("Μετά την ολοκλήρωση (REV-1.1).")
    assert [i["clauseId"] for i in data["items"]] == ["REV-1.1"]
    assert (data["policyCited"], data["dropped"], data["unknownHelp"]) == (1, 0, 0)


def test_policy_and_help_ids_in_one_answer_are_counted_apart():
    data = _citations("Κανόνας REV-1.1, REP-3.4, ADM-3.3. Οδηγός H-ADM-REP-3 και H-CLI-PRJ-1.", "H-ADM-REP-3")
    assert [i["clauseId"] for i in data["items"]] == ["REV-1.1"]
    assert (data["policyCited"], data["unknownPolicy"], data["dropped"]) == (1, 2, 2)
    assert (data["helpReferenced"], data["unknownHelp"]) == (1, 1)


def test_an_unknown_help_id_is_counted_as_help_not_as_a_policy_clause():
    data = _citations("Οδηγός H-CLI-PRJ-9.", "H-CLI-PRJ-1")
    assert (data["helpReferenced"], data["unknownHelp"], data["dropped"], data["unknownPolicy"]) == (0, 1, 0, 0)


def test_the_answer_text_is_never_touched():
    c = Citations()
    c.add_text("Οδηγός (H-CLI-PRJ-1).")
    assert "".join(c._text) == "Οδηγός (H-CLI-PRJ-1)."
