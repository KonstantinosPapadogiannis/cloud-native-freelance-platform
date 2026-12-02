from __future__ import annotations

import asyncio
import json
import logging
import os
import stat
from pathlib import Path
from typing import Any

import pytest

from app import cli_pool
from app.cli_agent import run_cli_agent
from app.cli_pool import CliPool, child_env, cli_argv
from app.memory import Conversation, StoredMessage
from app.policy import classified_tools
from app.settings import Settings

FAKE = str(Path(__file__).with_name("fake_claude.py"))
TOKEN = "jwt.secret.token"
URL = "http://127.0.0.1:8765/mcp"


def settings(**kw: Any) -> Settings:
    kw.setdefault("claude_bin", FAKE)
    return Settings(brain="claude-cli", mcp_url=URL, **kw)


@pytest.fixture(autouse=True)
def fake_cli_env(monkeypatch):
    """The fake CLI is steered by FAKE_CLAUDE_* variables, which the allowlist would otherwise drop."""
    monkeypatch.setattr(cli_pool, "_ENV_PREFIXES", (*cli_pool._ENV_PREFIXES, "FAKE_CLAUDE_"))


@pytest.fixture
def log(tmp_path, monkeypatch) -> Path:
    path = tmp_path / "fake.log"
    monkeypatch.setenv("FAKE_CLAUDE_LOG", str(path))
    return path


def records(path: Path, event: str) -> list[dict]:
    if not path.exists():
        return []
    rows = [json.loads(line) for line in path.read_text().splitlines()]
    return [r for r in rows if r["event"] == event]


def alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


async def say(pool: CliPool, text: str, user="u1", cid="c1", role="CLIENT", token=TOKEN) -> list[dict]:
    async with pool.session(user, cid, role, URL, token) as s:
        return [o async for o in s.turn(text)]


@pytest.fixture
async def pool(log):
    p = CliPool(settings())
    yield p
    await p.close_all()


def test_argv_keeps_security_flags():
    argv = cli_argv(settings(), "CLIENT", "/tmp/x/mcp.json")
    one = lambda flag: argv[argv.index(flag) + 1]
    assert argv[:2] == [FAKE, "-p"]
    assert one("--tools") == ""
    assert one("--permission-mode") == "dontAsk"
    assert one("--mcp-config") == "/tmp/x/mcp.json" and "--strict-mcp-config" in argv
    assert one("--setting-sources") == "" and "--no-session-persistence" in argv
    assert one("--input-format") == "stream-json" and one("--output-format") == "stream-json"
    allowed = argv[argv.index("--allowedTools") + 1 : argv.index("--disallowedTools")]
    hidden = argv[argv.index("--disallowedTools") + 1 : argv.index("--setting-sources")]
    assert allowed and all(a.startswith("mcp__ergohub__") for a in allowed)
    assert not any(classified_tools()[a.removeprefix("mcp__ergohub__")]["write"] for a in allowed)
    assert hidden and not set(allowed) & set(hidden)
    assert "--dangerously-skip-permissions" not in argv and "bypassPermissions" not in argv


async def test_no_token_in_argv_env_or_logs(pool, log, caplog):
    caplog.set_level(logging.DEBUG)
    await say(pool, "γεια")
    start = records(log, "start")[0]
    assert TOKEN not in " ".join(start["argv"])
    assert TOKEN not in json.dumps(start["env"])
    assert TOKEN in start["cfg_text"]  # the only place the token goes
    assert TOKEN not in caplog.text
    assert "ANTHROPIC_API_KEY" not in start["env"]


async def test_mcp_config_is_0600_and_removed(pool, log):
    await say(pool, "γεια")
    start = records(log, "start")[0]
    assert start["cfg_mode"] == 0o600
    assert not Path(start["cfg"]).exists()  # gone after init (Task 0 spike)
    workdir = Path(start["cwd"])
    assert stat.S_IMODE(workdir.stat().st_mode) == 0o700
    await pool.close_all()
    assert not workdir.exists()


async def test_second_turn_reuses_process(pool, log):
    first = await say(pool, "ένα")
    second = await say(pool, "δύο")
    assert len(records(log, "start")) == 1
    assert first[-1]["type"] == "result" and second[-1]["type"] == "result"
    assert [r["content"] for r in records(log, "message")] == ["ένα", "δύο"]


async def test_new_token_respawns(pool, log):
    await say(pool, "ένα")
    pid = records(log, "start")[0]["pid"]
    await say(pool, "δύο", token="another.jwt.token")
    starts = records(log, "start")
    assert len(starts) == 2 and not alive(pid)
    assert "another.jwt.token" in starts[1]["cfg_text"]


async def test_new_role_respawns(pool, log):
    await say(pool, "ένα", role="CLIENT")
    await say(pool, "δύο", role="FREELANCER")
    assert len(records(log, "start")) == 2


async def test_users_never_share_a_process(pool, log):
    await say(pool, "α", user="alice", cid="same")
    await say(pool, "β", user="bob", cid="same")
    pids = {r["pid"] for r in records(log, "start")}
    assert len(pids) == 2


async def test_idle_session_is_reaped(log):
    now = [1000.0]
    pool = CliPool(settings(cli_idle_seconds=600), clock=lambda: now[0])
    await say(pool, "α")
    pid = records(log, "start")[0]["pid"]
    now[0] += 599
    await pool.reap()
    assert alive(pid)
    now[0] += 2
    await pool.reap()
    assert not alive(pid)
    await say(pool, "β")  # a new process, and it is cold again
    assert len(records(log, "start")) == 2
    await pool.close_all()


async def test_disconnect_kills_session(pool, log):
    async with pool.session("u1", "c1", "CLIENT", URL, TOKEN) as s:
        turn = s.turn("hang")
        with pytest.raises(asyncio.TimeoutError):
            async with asyncio.timeout(0.5):
                async for _ in turn:
                    pass
    pid = records(log, "start")[0]["pid"]
    assert not alive(pid)
    await say(pool, "again")  # never reused half-way
    assert len(records(log, "start")) == 2


async def test_close_all_kills_processes(log):
    pool = CliPool(settings())
    await say(pool, "α", user="a")
    await say(pool, "β", user="b")
    pids = [r["pid"] for r in records(log, "start")]
    assert len(pids) == 2 and all(alive(p) for p in pids)
    await pool.close_all()
    assert not any(alive(p) for p in pids)


async def test_oldest_idle_session_makes_room(log):
    pool = CliPool(settings(cli_max_sessions=2))
    for user in ("a", "b", "c"):
        await say(pool, "x", user=user)
    pids = [r["pid"] for r in records(log, "start")]
    assert not alive(pids[0]) and alive(pids[1]) and alive(pids[2])
    await pool.close_all()


async def test_cold_session_gets_transcript(pool, log):
    conv = Conversation(
        "c1",
        "t",
        [
            StoredMessage(1, "USER", "Πρώτη", [], None),
            StoredMessage(2, "ASSISTANT", "Απάντηση", [], None),
            StoredMessage(3, "USER", "Δεύτερη", [], None),
        ],
        [],
    )

    async def ask(conv):
        return [
            e async for e in run_cli_agent(conv, URL, TOKEN, "CLIENT", settings(), user="u1", propose=None, pool=pool)
        ]

    events = await ask(conv)
    assert events[-1].event == "done"
    conv.messages += [StoredMessage(4, "ASSISTANT", "re", [], None), StoredMessage(5, "USER", "Τρίτη", [], None)]
    await ask(conv)
    sent = [r["content"] for r in records(log, "message")]
    assert "Προηγούμενη συζήτηση:" in sent[0] and "Πρώτη" in sent[0] and sent[0].endswith("Δεύτερη")
    assert sent[1] == "Τρίτη"  # the warm process already knows the rest
    assert len(records(log, "start")) == 1


async def test_service_shutdown_closes_the_pool(log):
    from app.main import create_app

    app = create_app(settings())
    async with app.router.lifespan_context(app):
        await say(app.state.cli_pool, "α")
        pid = records(log, "start")[0]["pid"]
        assert alive(pid)
    assert not alive(pid)


def test_warm_turn_carries_what_the_process_has_not_seen():
    from app.history import to_turn
    from app.prompts import FOLLOWUP_NOTE

    conv = Conversation(
        "c",
        "t",
        [
            StoredMessage(1, "USER", "Ανάρτησε", [], None),
            StoredMessage(2, "ASSISTANT", "Περιμένω", [], None),
            StoredMessage(3, "ACTION_RESULT", "ok", [], None),
        ],
        [],
    )
    out = to_turn(conv, followup=FOLLOWUP_NOTE)
    assert "Ανάρτησε" not in out and "Περιμένω" not in out
    assert out == f"Αποτέλεσμα ενέργειας: ok\n\n{FOLLOWUP_NOTE}"


async def test_process_is_recycled_after_max_turns(log):
    pool = CliPool(settings(cli_max_turns=2))
    for i in range(3):
        await say(pool, f"m{i}")
    starts = records(log, "start")
    assert len(starts) == 2 and not alive(starts[0]["pid"])  # the third question got a fresh, cold process
    await pool.close_all()


async def test_a_turn_in_progress_is_not_cut_off_by_a_new_token(pool, log):
    async with pool.session("u1", "c1", "CLIENT", URL, TOKEN) as running:
        pid = running.proc.pid
        second = asyncio.create_task(say(pool, "later", token="another.jwt.token"))
        await asyncio.sleep(0.3)
        assert alive(pid) and not second.done()  # it waits for the turn instead of killing it
    await second
    starts = records(log, "start")
    assert len(starts) == 2 and not alive(pid)


async def test_one_user_cannot_take_every_slot(log):
    pool = CliPool(settings(cli_max_sessions=4, cli_max_sessions_per_user=2))
    await say(pool, "x", user="bob", cid="b1")
    for cid in ("a1", "a2", "a3"):
        await say(pool, "x", user="alice", cid=cid)
    starts = records(log, "start")
    assert not alive(starts[1]["pid"])  # alice's own oldest went, not bob's
    assert alive(starts[0]["pid"]) and alive(starts[2]["pid"]) and alive(starts[3]["pid"])
    await pool.close_all()


def test_child_env_passes_only_the_allowlist(monkeypatch):
    for name in (
        "ASSISTANT_INTERNAL_KEY",
        "JWT_SECRET",
        "KNOWLEDGE_DB_PASSWORD",
        "ANTHROPIC_API_KEY",
        "ANTHROPIC_AUTH_TOKEN",
        "DATABASE_URL",
        "DB_PASS",
        "github_token",
        "GNOME_KEYRING_CONTROL",
    ):
        monkeypatch.setenv(name, "x")
    monkeypatch.setenv("DATABASE_URL", "postgres://user:pass@db:5432/app")
    kept = {
        "CLAUDE_CODE_OAUTH_TOKEN": "login",
        "CLAUDE_CONFIG_DIR": "/home/app/.claude",
        "LC_ALL": "C.UTF-8",
        "XDG_RUNTIME_DIR": "/run/user/1000",
        "HTTPS_PROXY": "http://proxy:3128",
        "no_proxy": "localhost",
        "SSL_CERT_FILE": "/etc/ssl/ca.pem",
        "NODE_OPTIONS": "--max-old-space-size=512",
        "TZ": "Europe/Athens",
    }
    for name, value in kept.items():
        monkeypatch.setenv(name, value)

    env = child_env()

    assert (
        not {
            "ASSISTANT_INTERNAL_KEY",
            "JWT_SECRET",
            "KNOWLEDGE_DB_PASSWORD",
            "ANTHROPIC_API_KEY",
            "ANTHROPIC_AUTH_TOKEN",
            "DATABASE_URL",
            "DB_PASS",
            "github_token",
            "GNOME_KEYRING_CONTROL",
        }
        & env.keys()
    )
    assert kept.items() <= env.items()
    assert "PATH" in env
