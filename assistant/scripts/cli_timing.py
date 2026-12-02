"""Dev only: time-to-first-token breakdown of the claude-cli brain. JWT from env ERGO_JWT, never written to disk.
Usage: ERGO_JWT=... .venv/bin/python scripts/cli_timing.py spawn|persistent|notools|spike|post|http"""

import asyncio
import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.cli_pool import CLI_NOTE as _CLI_NOTE
from app.cli_pool import PREFIX as _PREFIX
from app.cli_pool import SERVER_NAME, hidden_tools_for_role, read_tools_for_role
from app.prompts import system_prompt, today

TOKEN = os.environ.get("ERGO_JWT", "")
QS = [
    "Ποια είναι τα projects μου;",
    "Έχω νέες αιτήσεις στα projects μου; Πες μου ποιος έκανε αίτηση.",
    "Θέλω να αναρτήσω project: λογότυπο για καφετέρια, budget 300 ευρώ, προθεσμία σε 20 μέρες.",
]


def argv(cfg, role="CLIENT", stream_in=False):
    a = [
        "claude",
        "-p",
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        "--mcp-config",
        str(cfg),
        "--strict-mcp-config",
        "--tools",
        "",
        "--permission-mode",
        "dontAsk",
        "--allowedTools",
        *[_PREFIX + t for t in read_tools_for_role(role)],
        "--disallowedTools",
        *[_PREFIX + t for t in hidden_tools_for_role(role)],
        "--setting-sources",
        "",
        "--no-session-persistence",
        "--system-prompt",
        system_prompt(role, today()) + _CLI_NOTE,
        "--model",
        "sonnet",
    ]
    return a + (["--input-format", "stream-json"] if stream_in else [])


def cfgdir():
    wd = tempfile.mkdtemp()
    os.chmod(wd, 0o700)
    cfg = Path(wd) / "mcp.json"
    cfg.write_text(
        json.dumps(
            {
                "mcpServers": {
                    SERVER_NAME: {
                        "type": "http",
                        "url": "http://127.0.0.1:8765/mcp",
                        **({"headers": {"Authorization": f"Bearer {TOKEN}"}} if TOKEN else {}),
                    }
                }
            }
        )
    )
    os.chmod(cfg, 0o600)
    return wd, cfg


ENV = {k: v for k, v in os.environ.items() if k not in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ERGO_JWT")}


def track(o, t, m):
    if o.get("type") == "system" and o.get("subtype") == "init":
        m.setdefault("init", t)
    if o.get("type") == "stream_event":
        e = o["event"]
        if e.get("type") == "message_start":
            m.setdefault("model1", t)
            m["model_calls"] = m.get("model_calls", 0) + 1
        if (e.get("delta") or {}).get("type") == "text_delta":
            m.setdefault("first_text", t)
    if o.get("type") == "assistant":
        for b in o["message"].get("content", []):
            if b.get("type") == "tool_use":
                m.setdefault("tool_use", t)
                m.setdefault("tools", []).append(b["name"].removeprefix(_PREFIX))
    if o.get("type") == "user":
        m.setdefault("tool_result", t)
        c = o.get("message", {}).get("content")
        if isinstance(c, list) and any(isinstance(b, dict) and b.get("is_error") for b in c):
            m["tool_error"] = True
    if o.get("type") == "result":
        m["result"] = t
        if o.get("is_error"):
            m["result_error"] = True


def fmt(m):
    return {k: (round(v, 2) if isinstance(v, float) else v) for k, v in m.items()}


async def spawn_once(q):
    wd, cfg = cfgdir()
    t0 = time.monotonic()
    m = {}
    p = await asyncio.create_subprocess_exec(*argv(cfg), stdin=-1, stdout=-1, stderr=-3, env=ENV, cwd=wd, limit=1 << 24)
    p.stdin.write(q.encode())
    await p.stdin.drain()
    p.stdin.close()
    async for raw in p.stdout:
        track(json.loads(raw), time.monotonic() - t0, m)
    await p.wait()
    shutil.rmtree(wd)
    return m


async def persistent(qs, drop_cfg_after_init=False):
    wd, cfg = cfgdir()
    p = await asyncio.create_subprocess_exec(
        *argv(cfg, stream_in=True), stdin=-1, stdout=-1, stderr=-3, env=ENV, cwd=wd, limit=1 << 24
    )
    out = []
    # warm-up: wait for nothing; send first message immediately like a cold start
    for q in qs:
        m = {}
        ts = time.monotonic()
        p.stdin.write((json.dumps({"type": "user", "message": {"role": "user", "content": q}}) + "\n").encode())
        await p.stdin.drain()
        while True:
            raw = await p.stdout.readline()
            if not raw:
                break
            o = json.loads(raw)
            track(o, time.monotonic() - ts, m)
            if drop_cfg_after_init and cfg.exists() and o.get("type") == "system" and o.get("subtype") == "init":
                cfg.unlink()
                m["cfg_deleted"] = True
                m["mcp_servers"] = o.get("mcp_servers")
            if o.get("type") == "result":
                break
        out.append(m)
    p.stdin.close()
    await p.wait()
    shutil.rmtree(wd)
    return out


async def http_once(q, cid=None):
    """POST /assistant/chat on the new assistant (:8098). The first call has no conversation_id and learns it from the
    `conversation` event; later calls reuse it, so the CLI process is warm."""
    t0 = time.monotonic()
    m = {}
    body = {"message": q} if cid is None else {"conversation_id": cid, "message": q}
    async with (
        httpx.AsyncClient(timeout=180) as c,
        c.stream(
            "POST", "http://127.0.0.1:8098/assistant/chat", headers={"Authorization": f"Bearer {TOKEN}"}, json=body
        ) as r,
    ):
        if r.status_code != 200:
            return cid, {"status": r.status_code}
        ev = None
        async for line in r.aiter_lines():
            if line.startswith("event: "):
                ev = line[7:]
                t = time.monotonic() - t0
                if ev == "text":
                    m.setdefault("first_text", t)
                if ev == "tool_start":
                    m.setdefault("tool_start", t)
                    m["tool_calls"] = m.get("tool_calls", 0) + 1
                if ev == "confirm":
                    m.setdefault("confirm", t)
                if ev in ("done", "error"):
                    m[ev] = t
            elif line.startswith("data: ") and ev == "conversation":
                cid = json.loads(line[6:])["id"]
    return cid, m


async def main():
    mode = sys.argv[1]
    if mode == "spawn":
        for q in QS:
            for i in range(2):
                print("spawn", QS.index(q), fmt(await spawn_once(q)), flush=True)
    elif mode == "persistent":
        for i, m in enumerate(await persistent(QS[:2] + [QS[0]])):
            print("persistent msg", i, fmt(m), flush=True)
    elif mode == "notools":
        qs = [
            "Γεια, με τι μπορείς να με βοηθήσεις; Μία πρόταση.",
            "Και τι είναι ένα project στο ErgoHub; Μία πρόταση.",
            "Ευχαριστώ, κάτι άλλο σε μία πρόταση;",
        ]
        for i, m in enumerate(await persistent(qs)):
            print("persistent-notools msg", i, fmt(m), flush=True)
    elif mode == "spike":
        # Does a tool call still work when mcp.json is deleted right after init?
        qs = ["Γεια, πες μου μία πρόταση.", QS[0], QS[1]]
        for i, m in enumerate(await persistent(qs, drop_cfg_after_init=True)):
            print("spike msg", i, fmt(m), flush=True)
    elif mode == "post":
        # The write proposal as a follow-up message on a live process (the write is denied, as in the app).
        for i, m in enumerate(await persistent(["Γεια, πες μου μία πρόταση.", QS[2]])):
            print("post msg", i, fmt(m), flush=True)
    elif mode == "http":
        # first question is cold (spawns the process); the others are 2nd+ messages of the same conversation
        qs = [
            "Γεια, με τι μπορείς να με βοηθήσεις; Μία πρόταση.",
            "Και τι είναι ένα project στο ErgoHub; Μία πρόταση.",
        ] + QS
        cid = None
        for i, q in enumerate(qs):
            cid, m = await http_once(q, cid)
            print("http", i, "cold" if i == 0 else "warm", fmt(m), flush=True)


if __name__ == "__main__":
    asyncio.run(main())
