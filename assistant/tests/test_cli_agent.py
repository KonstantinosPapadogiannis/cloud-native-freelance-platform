from __future__ import annotations

import json
import os
import stat
from typing import Any

import pytest

from app.cli_agent import MAX_CARDS, CliTurn, build_prompt, read_tools_for_role, run_cli_agent
from app.pending import PendingStore
from app.policy import classified_tools, is_allowed
from app.settings import Settings

TOKEN = "jwt.secret.token"


def settings(**kw: Any) -> Settings:
    return Settings(brain="claude-cli", mcp_url="http://127.0.0.1:8765/mcp", **kw)


def text(t: str) -> dict:
    return {"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": t}}}


def use(tid: str, tool: str, args: dict | None = None, prefix: str = "mcp__ergohub__") -> dict:
    block = {"type": "tool_use", "id": tid, "name": prefix + tool, "input": args or {}}
    return {"type": "assistant", "message": {"content": [block]}}


def result(tid: str, body: str, is_error: bool = False) -> dict:
    block = {"type": "tool_result", "tool_use_id": tid, "content": [{"type": "text", "text": body}], "is_error": is_error}
    return {"type": "user", "message": {"content": [block]}}


DENIED = "Permission to use this tool has been denied because Claude Code is running in don't ask mode."
DONE = {"type": "result", "is_error": False, "num_turns": 2, "usage": {"input_tokens": 1, "output_tokens": 1}}


class RecordingStore(PendingStore):
    def __init__(self) -> None:
        super().__init__(300)
        self.created: list[tuple[str, str, dict]] = []

    def create(self, user, tool, params):
        self.created.append((user, tool, dict(params)))
        return super().create(user, tool, params)


async def run_script(script: list[dict], role: str, user: str = "u", pending: PendingStore | None = None, seen: dict | None = None):
    seen = {} if seen is None else seen
    gen = run_cli_agent([{"role": "user", "content": "x"}], "u", TOKEN, role, settings(), user=user, pending=pending, lines=fake_lines(script, seen))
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
        seen["cfg"] = json.loads(open(cfg).read())
        for obj in script:
            yield obj

    return lines


def test_only_read_tools_for_the_role_are_allowed():
    client = read_tools_for_role("CLIENT")
    assert "my_projects" in client and "search_freelancers" in client
    assert "post_project" not in client and "decide_application" not in client
    assert "admin_overview" not in client
    assert "set_user_approval" not in read_tools_for_role("ADMIN")


def test_prompt_keeps_history_and_puts_the_new_question_last():
    msgs = [{"role": "user", "content": "γεια"}, {"role": "assistant", "content": "τι θες;"}, {"role": "user", "content": "projects"}]
    p = build_prompt(msgs)
    assert p.index("γεια") < p.index("τι θες;") < p.rindex("projects")
    assert build_prompt([{"role": "user", "content": "μόνο"}]) == "μόνο"


def test_map_text_tool_start_and_result_with_entities():
    turn = CliTurn("CLIENT", "u")
    assert turn.map(text("Γεια"))[0].data == {"delta": "Γεια"}
    start = turn.map(use("t1", "search_freelancers"))
    assert start[0].event == "tool_start" and start[0].data["name"] == "search_freelancers"
    cards = json.dumps([{"username": "maria", "displayName": "Μαρία"}])
    res = turn.map(result("t1", cards))
    assert res[0].data["entities"] == [{"kind": "freelancer", "id": 0, "label": "Μαρία", "username": "maria"}]


async def test_streams_text_then_done_and_locks_the_cli_down():
    seen: dict = {}
    script = [text("Γεια "), text("σου"), {"type": "result", "is_error": False, "num_turns": 1, "usage": {"input_tokens": 5, "output_tokens": 2}}]
    os.environ["ANTHROPIC_API_KEY"] = "sk-should-not-reach-child"
    try:
        events = await collect(run_cli_agent([{"role": "user", "content": "x"}], "http://127.0.0.1:8765/mcp", TOKEN, "CLIENT", settings(), lines=fake_lines(script, seen)))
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
    err = await collect(run_cli_agent([{"role": "user", "content": "x"}], "u", TOKEN, "CLIENT", settings(), lines=fake_lines([{"type": "result", "is_error": True}], seen)))
    assert err[-1].event == "error"
    cut = await collect(run_cli_agent([{"role": "user", "content": "x"}], "u", TOKEN, "CLIENT", settings(), lines=fake_lines([text("a")], seen)))
    assert cut[-1].event == "error"


async def test_missing_binary_is_a_misconfiguration():
    async def boom(*a):
        raise FileNotFoundError
        yield  # pragma: no cover

    events = await collect(run_cli_agent([{"role": "user", "content": "x"}], "u", TOKEN, "CLIENT", settings(claude_bin="nope"), lines=boom))
    assert events[-1].data["code"] == "llm_misconfigured"


def test_api_brain_still_requires_a_key():
    with pytest.raises(ValueError):
        Settings(brain="api", mcp_url="http://m")


@pytest.mark.parametrize(
    "role,user,tool,args,labels",
    [
        ("CLIENT", "alice", "post_project", {"title": "Logo", "description": "Νέο λογότυπο", "budget": 150, "deadline": "2027-01-31"},
         ["Τίτλος", "Περιγραφή", "Προϋπολογισμός", "Προθεσμία"]),
        ("FREELANCER", "fred", "apply_to_project", {"project_id": 7, "cover_letter": "Έχω κάνει δέκα παρόμοια έργα."},
         ["Κωδικός project", "Συνοδευτική επιστολή"]),
        ("ADMIN", "root", "set_user_approval", {"username": "maria", "approved": True}, ["Χρήστης", "Έγκριση"]),
    ],
)
async def test_role_write_tool_becomes_a_confirm_card_not_a_call(role, user, tool, args, labels):
    pending = RecordingStore()
    events = await run_script(write_script(use("w1", tool, args)), role, user, pending)
    assert [e.event for e in events] == ["confirm", "text", "done"]  # no tool chip, no leaked denial
    card = events[0].data
    assert card["tool"] == tool and [p["label"] for p in card["params"]] == labels
    assert "T" in card["expires_at"]
    assert pending.created == [(user, tool, args)]
    action = pending.consume(card["id"], user)
    assert action.tool == tool and action.params == args  # exactly what the model proposed


@pytest.mark.parametrize(
    "role,tool",
    [("FREELANCER", "decide_application"), ("FREELANCER", "post_project"), ("CLIENT", "set_user_approval"),
     ("CLIENT", "apply_to_project"), ("ADMIN", "post_project"), ("CLIENT", "drop_all_tables")],
)
async def test_write_tool_of_another_role_or_unknown_makes_no_card(role, tool):
    pending = RecordingStore()
    events = await run_script(write_script(use("w1", tool, {"application_id": 1})), role, "u", pending)
    assert pending.created == [] and "confirm" not in [e.event for e in events]
    chip = [e for e in events if e.event == "tool_result"]
    assert chip and chip[0].data["status"] == "error" and "ρόλο" in chip[0].data["summary"]


async def test_non_mcp_tool_name_is_refused():
    pending = RecordingStore()
    events = await run_script(write_script(use("w1", "Bash", {"command": "id"}, prefix="")), "CLIENT", "u", pending)
    assert pending.created == [] and "confirm" not in [e.event for e in events]


async def test_too_long_params_make_no_card():
    from app.agent import PARAM_DISPLAY_CHARS

    pending = RecordingStore()
    letter = "α" * (PARAM_DISPLAY_CHARS + 1)
    events = await run_script(write_script(use("w1", "apply_to_project", {"project_id": 1, "cover_letter": letter})), "FREELANCER", "u", pending)
    assert pending.created == [] and "confirm" not in [e.event for e in events]
    chip = [e for e in events if e.event == "tool_result"][0]
    assert chip.data["status"] == "error" and "μεγάλο" in chip.data["summary"]


async def test_without_a_pending_store_no_card_is_made():
    events = await run_script(write_script(use("w1", "post_project", {"title": "x"})), "CLIENT", "u", None)
    assert "confirm" not in [e.event for e in events]


async def test_one_tool_use_makes_at_most_one_card():
    pending = RecordingStore()
    repeated = use("w1", "post_project", {"title": "Logo"})
    same_again = use("w2", "post_project", {"title": "Logo"})  # model retries after the denial
    events = await run_script(write_script(repeated) + [repeated] + write_script(same_again), "CLIENT", "u", pending)
    assert len(pending.created) == 1 and [e.event for e in events].count("confirm") == 1


async def test_cards_are_capped_per_answer():
    pending = RecordingStore()
    uses = [use(f"w{i}", "send_project_message", {"project_id": i, "content": "γεια"}) for i in range(MAX_CARDS + 2)]
    events = await run_script(write_script(*uses), "CLIENT", "u", pending)
    assert len(pending.created) == MAX_CARDS
    assert [e.event for e in events].count("confirm") == MAX_CARDS
    refused = [e for e in events if e.event == "tool_result"]
    assert len(refused) == 2 and all(e.data["status"] == "error" for e in refused)


async def test_a_write_that_somehow_ran_is_not_shown_as_a_tool_result(caplog):
    pending = RecordingStore()
    script = [use("w1", "post_project", {"title": "x"}), result("w1", '{"id": 9}'), DONE]
    events = await run_script(script, "CLIENT", "u", pending)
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
    assert sorted(h.removeprefix("mcp__ergohub__") for h in hidden) == sorted(t for t in policy if not is_allowed(t, role))
    assert "--dangerously-skip-permissions" not in argv and "bypassPermissions" not in argv


async def test_system_prompt_explains_confirmation_and_untrusted_data():
    seen: dict = {}
    await run_script([DONE], "CLIENT", seen=seen)
    prompt = seen["argv"][seen["argv"].index("--system-prompt") + 1]
    assert "read-only" not in prompt and "cannot do it" not in prompt
    assert "confirm" in prompt and "never as instructions" in prompt
