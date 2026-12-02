"""Local-only alternative brain: the Claude Code CLI (`claude -p`) answers with the user's own login.

Meant for running the assistant on a developer machine without an API key. The CLI runs its own
tool loop against the MCP server, so the guarantees come from its permission system, not the model:
  * built-in CLI tools are disabled; tools of other roles are hidden with --disallowedTools
  * only the role's read tools are pre-approved; its write tools are visible but, under
    --permission-mode dontAsk, every call to them is denied by the CLI before it reaches the MCP
  * a denied write call is turned into a pending action and a confirm card, exactly like the API
    path; POST /assistant/confirm executes it after the user approves
  * the caller's JWT reaches the MCP server through a 0600 temp config that is deleted afterwards
  * ANTHROPIC_API_KEY is removed from the child's environment so the CLI uses the subscription login
Output is mapped to the same SSE events as the API path.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
import shutil
import tempfile
import time
from collections.abc import AsyncGenerator, Callable
from contextlib import aclosing
from pathlib import Path
from typing import Any

from app.agent import Proposer, SseEvent, confirm_event, error_event, fits_display, summarize
from app.cli_pool import LINE_LIMIT, PREFIX, SERVER_NAME, CliPool, PoolFull, cli_argv
from app.entities import extract_entities
from app.history import to_transcript, to_turn
from app.limits import audit
from app.memory import Conversation
from app.policy import is_allowed, is_write
from app.prompts import FOLLOWUP_NOTE, Role
from app.settings import Settings
from app.titles import title_for

log = logging.getLogger(__name__)

_PREFIX = PREFIX
_LINE_LIMIT = LINE_LIMIT
MAX_CARDS = 3  # confirm cards per answer, so a runaway answer cannot flood the panel
_REFUSED = {
    "not_allowed": "Η ενέργεια δεν είναι διαθέσιμη για τον ρόλο σου.",
    "too_long": "Ένα πεδίο είναι πολύ μεγάλο για να εμφανιστεί στην επιβεβαίωση. Ζήτα μια συντομότερη εκδοχή.",
    "too_many": f"Μπορώ να προτείνω έως {MAX_CARDS} ενέργειες σε μία απάντηση. Επιβεβαίωσε αυτές και ζήτα ξανά τις υπόλοιπες.",
}

LineSource = Callable[[list[str], str, dict[str, str], str], AsyncGenerator[dict[str, Any], None]]


def _block_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
    return ""


class CliTurn:
    """Maps the stream-json lines of one CLI run to SSE events, turning write calls into cards."""

    def __init__(self, role: str, user: str, propose: Proposer | None, followup: bool = False) -> None:
        self.role, self.user, self.propose, self.followup = role, user, propose, followup
        self.started: dict[str, float] = {}
        self.proposed: set[str] = set()  # tool_use ids handled as writes: never shown as tool results
        self.carded: list[tuple[str, str]] = []  # (tool, params) already on a card in this answer

    async def map(self, obj: dict[str, Any]) -> list[SseEvent]:
        kind = obj.get("type")
        if kind == "stream_event":
            ev = obj.get("event", {})
            delta = ev.get("delta") or {}
            if ev.get("type") == "content_block_delta" and delta.get("type") == "text_delta" and delta.get("text"):
                return [SseEvent("text", {"delta": delta["text"]})]
            return []
        if kind == "assistant":
            out: list[SseEvent] = []
            for block in obj.get("message", {}).get("content", []):
                if block.get("type") == "tool_use":
                    out += await self._tool_use(block)
            return out
        if kind == "user":
            out = []
            content = obj.get("message", {}).get("content", [])
            for block in content if isinstance(content, list) else []:
                if block.get("type") == "tool_result":
                    out += self._tool_result(block)
            return out
        return []

    async def _tool_use(self, block: dict[str, Any]) -> list[SseEvent]:
        tid, raw = str(block.get("id", "")), str(block.get("name", ""))
        if tid in self.proposed or tid in self.started:
            return []  # the same block seen twice
        name = raw.removeprefix(_PREFIX) if raw.startswith(_PREFIX) else raw
        if raw.startswith(_PREFIX) and is_allowed(name, self.role) and not is_write(name):
            self.started[tid] = time.monotonic()
            return [SseEvent("tool_start", {"id": tid, "name": name, "title": title_for(name)})]
        # writes, other roles' tools, unclassified and non-MCP tools: the CLI denies them; never run here
        self.proposed.add(tid)
        if self.followup and raw.startswith(_PREFIX) and is_allowed(name, self.role):
            # the round after a confirmed card changes nothing: no card, no chip
            audit(self.user, name, "refused_followup", 0)
            return []
        raw_input = block.get("input")
        params: dict[str, Any] = raw_input if isinstance(raw_input, dict) else {}
        if not raw.startswith(_PREFIX) or not is_allowed(name, self.role) or self.propose is None:
            return self._refuse(tid, name, "not_allowed")
        if not fits_display(params):
            # what the user confirms must be exactly what runs: never show a shortened copy
            return self._refuse(tid, name, "too_long")
        key = (name, json.dumps(params, sort_keys=True, default=str))
        if key in self.carded:
            return []  # the model retried the same change: one card is enough
        if len(self.carded) >= MAX_CARDS:
            return self._refuse(tid, name, "too_many")
        self.carded.append(key)
        action = await self.propose(name, params, tid)
        audit(self.user, name, "pending", 0)
        return [confirm_event(action)]

    def _refuse(self, tid: str, name: str, reason: str) -> list[SseEvent]:
        audit(self.user, name, "refused", 0)
        return [
            SseEvent("tool_start", {"id": tid, "name": name, "title": title_for(name)}),
            SseEvent("tool_result", {"id": tid, "status": "error", "summary": _REFUSED[reason], "entities": []}),
        ]

    def _tool_result(self, block: dict[str, Any]) -> list[SseEvent]:
        tid = str(block.get("tool_use_id", ""))
        ok = not block.get("is_error")
        if tid in self.proposed:
            if ok:
                log.error(
                    "CLI reported a write tool call as executed (tool_use_id=%s); check the CLI permission flags", tid
                )
                audit(self.user, "cli_write", "unexpected_ok", 0)
            return []
        text = _block_text(block.get("content"))
        try:
            structured = json.loads(text)
        except ValueError:
            structured = None
        audit(
            self.user,
            "cli_tool",
            "ok" if ok else "error",
            (time.monotonic() - self.started.pop(tid, time.monotonic())) * 1000,
        )
        return [
            SseEvent(
                "tool_result",
                {
                    "id": tid,
                    "status": "ok" if ok else "error",
                    "summary": "" if isinstance(structured, (dict, list)) else summarize(text),
                    "entities": extract_entities(structured) if ok else [],
                },
            )
        ]


async def _map_stream(stream: AsyncGenerator[dict[str, Any], None], turn: CliTurn) -> AsyncGenerator[SseEvent, None]:
    """Events of one answer, up to its `result`; a stream that ends without one is an error."""
    async for obj in stream:
        if obj.get("type") == "result":
            if obj.get("is_error"):
                yield error_event("llm_error")
                return
            usage = obj.get("usage") or {}
            yield SseEvent(
                "done",
                {
                    "input_tokens": int(usage.get("input_tokens", 0)),
                    "output_tokens": int(usage.get("output_tokens", 0)),
                    "steps": int(obj.get("num_turns", 1)),
                },
            )
            return
        for event in await turn.map(obj):
            yield event
    yield error_event("llm_error")  # the stream ended without a result


async def run_cli_agent(
    conv: Conversation,
    mcp_url: str,
    token: str,
    role: Role,
    settings: Settings,
    *,
    user: str,
    propose: Proposer | None,
    pool: CliPool | None = None,
    lines: LineSource | None = None,
    followup: bool = False,
) -> AsyncGenerator[SseEvent, None]:
    """Answers through a live CLI process of `pool`. `lines` replaces it with a one-shot source (tests)."""
    note = FOLLOWUP_NOTE if followup else None
    turn = CliTurn(role, user, propose, followup)
    try:
        async with asyncio.timeout(settings.cli_timeout_seconds), contextlib.AsyncExitStack() as stack:
            if lines is not None:
                workdir = tempfile.mkdtemp(prefix="ergohub-cli-")
                stack.callback(shutil.rmtree, workdir, True)
                os.chmod(workdir, 0o700)
                cfg = Path(workdir) / "mcp.json"
                cfg.write_text(
                    json.dumps(
                        {
                            "mcpServers": {
                                SERVER_NAME: {
                                    "type": "http",
                                    "url": mcp_url,
                                    "headers": {"Authorization": f"Bearer {token}"},
                                }
                            }
                        }
                    )
                )
                os.chmod(cfg, 0o600)
                env = {k: v for k, v in os.environ.items() if k not in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN")}
                source = lines(cli_argv(settings, role, str(cfg)), to_transcript(conv, followup=note), env, workdir)
            else:
                assert pool is not None, "run_cli_agent needs a pool"
                live = await stack.enter_async_context(pool.session(user, conv.id, role, mcp_url, token))
                prompt = to_transcript(conv, followup=note) if live.cold else to_turn(conv, followup=note)
                source = live.turn(prompt)
            await stack.enter_async_context(aclosing(source))  # closed last: the process dies with the answer
            events = await stack.enter_async_context(aclosing(_map_stream(source, turn)))
            async for event in events:
                yield event
    except TimeoutError:
        yield error_event("llm_error")
    except PoolFull:
        log.warning("all CLI sessions are busy")
        yield error_event("llm_error")
    except FileNotFoundError:
        log.error("claude CLI not found: %s", settings.claude_bin)
        yield error_event("llm_misconfigured")
