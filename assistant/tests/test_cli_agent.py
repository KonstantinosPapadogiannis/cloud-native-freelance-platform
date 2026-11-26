from __future__ import annotations

import json
import os
import stat
from typing import Any

import pytest

from app.cli_agent import build_prompt, map_line, read_tools_for_role, run_cli_agent
from app.settings import Settings

TOKEN = "jwt.secret.token"


def settings(**kw: Any) -> Settings:
    return Settings(brain="claude-cli", mcp_url="http://127.0.0.1:8765/mcp", **kw)


def text(t: str) -> dict:
    return {"type": "stream_event", "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": t}}}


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


def test_map_line_text_tool_start_and_result_with_entities():
    started: dict = {}
    assert map_line(text("Γεια"), started, "CLIENT", "u")[0].data == {"delta": "Γεια"}
    start = map_line({"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "t1", "name": "mcp__ergohub__search_freelancers", "input": {}}]}}, started, "CLIENT", "u")
    assert start[0].event == "tool_start" and start[0].data["name"] == "search_freelancers"
    cards = json.dumps([{"username": "maria", "displayName": "Μαρία"}])
    res = map_line({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t1", "content": [{"type": "text", "text": cards}]}]}}, started, "CLIENT", "u")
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
    allowed = argv[argv.index("--allowedTools") + 1 : argv.index("--setting-sources")]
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
