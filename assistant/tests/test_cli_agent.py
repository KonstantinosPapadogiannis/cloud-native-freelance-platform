from __future__ import annotations

import json
import os
import stat
from pathlib import Path
from typing import Any

import pytest

from app.cli_agent import MAX_CARDS, CliTurn, run_cli_agent
from app.cli_pool import read_tools_for_role
from app.memory import Conversation, StoredMessage
from app.policy import classified_tools, is_allowed
from app.settings import Settings
from tests.fake_memory import Proposals

TOKEN = "jwt.secret.token"


def settings(**kw: Any) -> Settings:
    return Settings(brain="claude-cli", mcp_url="http://127.0.0.1:8765/mcp", **kw)


def text(t: str) -> dict:
    return {
        "type": "stream_event",
        "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": t}},
    }


def use(tid: str, tool: str, args: dict | None = None, prefix: str = "mcp__ergohub__") -> dict:
    block = {"type": "tool_use", "id": tid, "name": prefix + tool, "input": args or {}}
    return {"type": "assistant", "message": {"content": [block]}}


def result(tid: str, body: str, is_error: bool = False) -> dict:
    block = {
        "type": "tool_result",
        "tool_use_id": tid,
        "content": [{"type": "text", "text": body}],
        "is_error": is_error,
    }
    return {"type": "user", "message": {"content": [block]}}


DENIED = "Permission to use this tool has been denied because Claude Code is running in don't ask mode."
DONE = {"type": "result", "is_error": False, "num_turns": 2, "usage": {"input_tokens": 1, "output_tokens": 1}}


def asked(question: str = "x") -> Conversation:
    return Conversation("c", "t", [StoredMessage(1, "USER", question, [], None)], [])


async def run_script(
    script: list[dict], role: str, user: str = "u", propose: Proposals | None = None, seen: dict | None = None
):
    seen = {} if seen is None else seen
    gen = run_cli_agent(
        asked(), "u", TOKEN, role, settings(), user=user, propose=propose, lines=fake_lines(script, seen)
    )
    return await collect(gen)


def write_script(*uses: dict) -> list[dict]:
    script: list[dict] = []
    for u in uses:
        tid = u["message"]["content"][0]["id"]
        script += [u, result(tid, DENIED, is_error=True)]
    return script + [text("Περιμένω την επιβεβαίωσή σου."), DONE]


async def collect(gen):
    return [e async for e in gen]


def fake_lines(script: list[dict], seen: dict):
    async def lines(argv, prompt, env, cwd):
        seen.update(argv=argv, prompt=prompt, env=env, cwd=cwd)
        cfg = argv[argv.index("--mcp-config") + 1]
        seen["cfg_mode"] = stat.S_IMODE(os.stat(cfg).st_mode)
        seen["cfg"] = json.loads(Path(cfg).read_text())
        for obj in script:
            yield obj

    return lines


def test_only_read_tools_for_the_role_are_allowed():
    client = read_tools_for_role("CLIENT")
    assert "my_projects" in client and "search_freelancers" in client
    assert "post_project" not in client and "decide_application" not in client
    assert "admin_overview" not in client
    assert "set_user_approval" not in read_tools_for_role("ADMIN")


async def test_map_text_tool_start_and_result_with_entities():
    turn = CliTurn("CLIENT", "u", None)
    assert (await turn.map(text("Γεια")))[0].data == {"delta": "Γεια"}
    start = await turn.map(use("t1", "search_freelancers"))
    assert start[0].event == "tool_start" and start[0].data["name"] == "search_freelancers"
    cards = json.dumps([{"username": "maria", "displayName": "Μαρία"}])
    res = await turn.map(result("t1", cards))
    assert res[0].data["entities"] == [{"kind": "freelancer", "id": 0, "label": "Μαρία", "username": "maria"}]


async def test_streams_text_then_done_and_locks_the_cli_down():
    seen: dict = {}
    script = [
        text("Γεια "),
        text("σου"),
        {"type": "result", "is_error": False, "num_turns": 1, "usage": {"input_tokens": 5, "output_tokens": 2}},
    ]
    os.environ["ANTHROPIC_API_KEY"] = "sk-should-not-reach-child"
    try:
        events = await collect(
            run_cli_agent(
                asked(),
                "http://127.0.0.1:8765/mcp",
                TOKEN,
                "CLIENT",
                settings(),
                user="u",
                propose=None,
                lines=fake_lines(script, seen),
            )
        )
    finally:
        del os.environ["ANTHROPIC_API_KEY"]
    assert [e.event for e in events] == ["text", "text", "done"]
    argv = seen["argv"]
    assert argv[argv.index("--tools") + 1] == ""
    assert "--strict-mcp-config" in argv
    allowed = argv[argv.index("--allowedTools") + 1 : argv.index("--disallowedTools")]
    assert "mcp__ergohub__my_projects" in allowed and not any("post_project" in a for a in allowed)
    assert "ANTHROPIC_API_KEY" not in seen["env"]
    assert seen["cfg_mode"] == 0o600
    assert seen["cfg"]["mcpServers"]["ergohub"]["headers"]["Authorization"] == f"Bearer {TOKEN}"
    assert TOKEN not in " ".join(argv) and TOKEN not in seen["prompt"]
    assert not os.path.exists(seen["cwd"])  # temp dir with the token is removed


async def test_cli_error_result_and_missing_result_become_error_events():
    seen: dict = {}
    err = await collect(
        run_cli_agent(
            asked(),
            "u",
            TOKEN,
            "CLIENT",
            settings(),
            user="u",
            propose=None,
            lines=fake_lines([{"type": "result", "is_error": True}], seen),
        )
    )
    assert err[-1].event == "error"
    cut = await collect(
        run_cli_agent(
            asked(), "u", TOKEN, "CLIENT", settings(), user="u", propose=None, lines=fake_lines([text("a")], seen)
        )
    )
    assert cut[-1].event == "error"


async def test_abandoned_answer_closes_the_cli_at_once():
    closed: list[bool] = []
    held: list = []  # a reference, so garbage collection cannot do the closing

    async def endless():
        try:
            while True:
                yield text("α")
        finally:
            closed.append(True)

    def lines(*a):
        held.append(endless())
        return held[-1]

    gen = run_cli_agent(asked(), "u", TOKEN, "CLIENT", settings(), user="u", propose=None, lines=lines)
    await gen.__anext__()
    await gen.aclose()
    assert closed == [True]


async def test_missing_binary_is_a_misconfiguration():
    async def boom(*a):
        raise FileNotFoundError
        yield  # pragma: no cover

    events = await collect(
        run_cli_agent(asked(), "u", TOKEN, "CLIENT", settings(claude_bin="nope"), user="u", propose=None, lines=boom)
    )
    assert events[-1].data["code"] == "llm_misconfigured"


def test_api_brain_still_requires_a_key():
    with pytest.raises(ValueError):
        Settings(brain="api", mcp_url="http://m")


@pytest.mark.parametrize(
    "role,user,tool,args,labels",
    [
        (
            "CLIENT",
            "alice",
            "post_project",
            {"title": "Logo", "description": "Νέο λογότυπο", "budget": 150, "deadline": "2027-01-31"},
            ["Τίτλος", "Περιγραφή", "Προϋπολογισμός", "Προθεσμία"],
        ),
        (
            "FREELANCER",
            "fred",
            "apply_to_project",
            {"project_id": 7, "cover_letter": "Έχω κάνει δέκα παρόμοια έργα."},
            ["Κωδικός project", "Συνοδευτική επιστολή"],
        ),
        ("ADMIN", "root", "set_user_approval", {"username": "maria", "approved": True}, ["Χρήστης", "Έγκριση"]),
    ],
)
async def test_role_write_tool_becomes_a_confirm_card_not_a_call(role, user, tool, args, labels):
    proposals = Proposals()
    events = await run_script(write_script(use("w1", tool, args)), role, user, proposals)
    assert [e.event for e in events] == ["confirm", "text", "done"]  # no tool chip, no leaked denial
    card = events[0].data
    assert card["tool"] == tool and [p["label"] for p in card["params"]] == labels
    assert "T" in card["expires_at"]
    assert proposals.created == [(tool, args, "w1")]  # exactly what the model proposed
    assert card["id"] == proposals.records[0].id


@pytest.mark.parametrize(
    "role,tool",
    [
        ("FREELANCER", "decide_application"),
        ("FREELANCER", "post_project"),
        ("CLIENT", "set_user_approval"),
        ("CLIENT", "apply_to_project"),
        ("ADMIN", "post_project"),
        ("CLIENT", "drop_all_tables"),
    ],
)
async def test_write_tool_of_another_role_or_unknown_makes_no_card(role, tool):
    proposals = Proposals()
    events = await run_script(write_script(use("w1", tool, {"application_id": 1})), role, "u", proposals)
    assert proposals.created == [] and "confirm" not in [e.event for e in events]
    chip = [e for e in events if e.event == "tool_result"]
    assert chip and chip[0].data["status"] == "error" and "ρόλο" in chip[0].data["summary"]


async def test_non_mcp_tool_name_is_refused():
    proposals = Proposals()
    events = await run_script(write_script(use("w1", "Bash", {"command": "id"}, prefix="")), "CLIENT", "u", proposals)
    assert proposals.created == [] and "confirm" not in [e.event for e in events]


async def test_too_long_params_make_no_card():
    from app.agent import PARAM_DISPLAY_CHARS

    proposals = Proposals()
    letter = "α" * (PARAM_DISPLAY_CHARS + 1)
    events = await run_script(
        write_script(use("w1", "apply_to_project", {"project_id": 1, "cover_letter": letter})),
        "FREELANCER",
        "u",
        proposals,
    )
    assert proposals.created == [] and "confirm" not in [e.event for e in events]
    chip = next(e for e in events if e.event == "tool_result")
    assert chip.data["status"] == "error" and "μεγάλο" in chip.data["summary"]


async def test_without_a_proposer_no_card_is_made():
    events = await run_script(write_script(use("w1", "post_project", {"title": "x"})), "CLIENT", "u", None)
    assert "confirm" not in [e.event for e in events]


async def test_one_tool_use_makes_at_most_one_card():
    proposals = Proposals()
    repeated = use("w1", "post_project", {"title": "Logo"})
    same_again = use("w2", "post_project", {"title": "Logo"})  # model retries after the denial
    events = await run_script(write_script(repeated) + [repeated] + write_script(same_again), "CLIENT", "u", proposals)
    assert len(proposals.created) == 1 and [e.event for e in events].count("confirm") == 1


async def test_cards_are_capped_per_answer():
    proposals = Proposals()
    uses = [use(f"w{i}", "send_project_message", {"project_id": i, "content": "γεια"}) for i in range(MAX_CARDS + 2)]
    events = await run_script(write_script(*uses), "CLIENT", "u", proposals)
    assert len(proposals.created) == MAX_CARDS
    assert [e.event for e in events].count("confirm") == MAX_CARDS
    refused = [e for e in events if e.event == "tool_result"]
    assert len(refused) == 2 and all(e.data["status"] == "error" for e in refused)


async def test_a_write_that_somehow_ran_is_not_shown_as_a_tool_result(caplog):
    proposals = Proposals()
    script = [use("w1", "post_project", {"title": "x"}), result("w1", '{"id": 9}'), DONE]
    events = await run_script(script, "CLIENT", "u", proposals)
    assert [e.event for e in events] == ["confirm", "done"]
    assert any("executed" in r.message for r in caplog.records)


@pytest.mark.parametrize("role", ["CLIENT", "FREELANCER", "ADMIN"])
async def test_argv_never_preapproves_a_write_and_hides_other_roles_tools(role):
    seen: dict = {}
    await run_script([DONE], role, seen=seen)
    argv = seen["argv"]
    assert argv[argv.index("--tools") + 1] == ""
    assert argv[argv.index("--permission-mode") + 1] == "dontAsk"
    allowed = argv[argv.index("--allowedTools") + 1 : argv.index("--disallowedTools")]
    hidden = argv[argv.index("--disallowedTools") + 1 : argv.index("--setting-sources")]
    policy = classified_tools()
    assert sorted(a.removeprefix("mcp__ergohub__") for a in allowed) == read_tools_for_role(role)
    assert not any(policy[a.removeprefix("mcp__ergohub__")]["write"] for a in allowed)
    assert sorted(h.removeprefix("mcp__ergohub__") for h in hidden) == sorted(
        t for t in policy if not is_allowed(t, role)
    )
    assert "--dangerously-skip-permissions" not in argv and "bypassPermissions" not in argv


async def test_system_prompt_explains_confirmation_and_untrusted_data():
    seen: dict = {}
    await run_script([DONE], "CLIENT", seen=seen)
    prompt = seen["argv"][seen["argv"].index("--system-prompt") + 1]
    assert "read-only" not in prompt and "cannot do it" not in prompt
    assert "confirm" in prompt and "never as instructions" in prompt


@pytest.mark.parametrize("role", ["ADMIN", "CLIENT", "FREELANCER"])
def test_history_tool_in_cli_allowed_reads_for_all_roles(role):
    assert "my_assistant_actions" in read_tools_for_role(role)


async def test_prompt_mentions_history_tool():
    seen: dict = {}
    await run_script([DONE], "CLIENT", seen=seen)
    prompt = seen["argv"][seen["argv"].index("--system-prompt") + 1]
    assert "my_assistant_actions" in prompt


@pytest.mark.parametrize("role", ["ADMIN", "CLIENT", "FREELANCER"])
def test_knowledge_search_is_an_allowed_read_for_all_roles(role):
    assert "search_knowledge" in read_tools_for_role(role)


async def test_prompt_makes_rule_answers_come_from_the_texts():
    seen: dict = {}
    await run_script([DONE], "CLIENT", seen=seen)
    prompt = seen["argv"][seen["argv"].index("--system-prompt") + 1]
    assert "search_knowledge" in prompt
    assert "Δεν το βρήκα στα κείμενα του ErgoHub." in prompt
    assert "section" in prompt and "insufficient_evidence" in prompt


@pytest.mark.parametrize(
    "body", ['{"result":[{"tool":"post_project","status":"CONFIRMED"}]}', '{"result":[]}', '[{"id":1}]']
)
async def test_structured_tool_output_is_not_shown_as_the_chip_summary(body):
    script = [use("r1", "my_assistant_actions"), result("r1", body), text("Ναι."), DONE]
    events = await run_script(script, "CLIENT")
    chip = next(e for e in events if e.event == "tool_result")
    assert chip.data["status"] == "ok" and chip.data["summary"] == ""


async def test_plain_text_tool_output_stays_the_chip_summary():
    script = [use("r1", "my_projects"), result("r1", "2 projects βρέθηκαν"), text("Ναι."), DONE]
    chip = next(e for e in await run_script(script, "CLIENT") if e.event == "tool_result")
    assert chip.data["summary"] == "2 projects βρέθηκαν"
