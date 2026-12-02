#!/usr/bin/env python3
"""Stand-in for the `claude` CLI in stream-json mode. Records what it was started with, then answers
every user line with an init line (the first time), one text delta and a result."""

import json
import os
import stat
import sys
import time
from pathlib import Path

log = os.environ["FAKE_CLAUDE_LOG"]


def record(**kw):
    with open(log, "a") as f:
        f.write(json.dumps(kw) + "\n")


argv = sys.argv[1:]
cfg = argv[argv.index("--mcp-config") + 1]
record(
    event="start",
    pid=os.getpid(),
    argv=argv,
    env=dict(os.environ),
    cwd=os.getcwd(),
    cfg=cfg,
    cfg_mode=stat.S_IMODE(os.stat(cfg).st_mode),
    cfg_text=Path(cfg).read_text(),
)


def emit(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


first = True
for raw in sys.stdin:
    msg = json.loads(raw)["message"]["content"]
    record(event="message", pid=os.getpid(), content=msg)
    if first:
        emit({"type": "system", "subtype": "init", "mcp_servers": [{"name": "ergohub", "status": "connected"}]})
        first = False
    if "hang" in msg:
        time.sleep(3600)
    emit(
        {
            "type": "stream_event",
            "event": {"type": "content_block_delta", "delta": {"type": "text_delta", "text": "re:" + msg}},
        }
    )
    emit({"type": "result", "is_error": False, "num_turns": 1, "usage": {"input_tokens": 1, "output_tokens": 1}})
