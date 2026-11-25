"""Claude tool-use loop that turns a conversation into a stream of SSE events.

Event contract (one `event:` name per type, JSON data):
  text         {delta}
  tool_start   {id, name, title}
  tool_result  {id, status: "ok" | "error", summary}
  done         {input_tokens, output_tokens, steps}
  error        {code, message}
(`confirm` is added with the write-tool policy in the safety task.)
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, AsyncIterator, TypedDict

from app.llm import LlmClient, LlmError, TextDelta, ToolCall, TurnEnd
from app.mcp_client import McpAuthError, McpSession
from app.prompts import Role, system_prompt
from app.settings import Settings
from app.titles import title_for

log = logging.getLogger(__name__)

MAX_TOOL_RESULT_CHARS = 12_000
SUMMARY_CHARS = 160


class ChatMessage(TypedDict):
    role: str
    content: str


@dataclass(frozen=True)
class SseEvent:
    event: str
    data: dict[str, Any]


ERROR_MESSAGES: dict[str, str] = {
    "max_steps": "Η ερώτηση χρειάστηκε περισσότερα βήματα από το επιτρεπτό όριο. Δοκίμασε να τη χωρίσεις σε μικρότερα κομμάτια.",
    "unauthorized": "Η συνεδρία σου έληξε. Συνδέσου ξανά για να συνεχίσεις.",
    "llm_rate_limited": "Ο βοηθός έχει πολλές αιτήσεις αυτή τη στιγμή. Δοκίμασε ξανά σε λίγο.",
    "llm_unavailable": "Ο βοηθός δεν είναι διαθέσιμος προσωρινά. Δοκίμασε ξανά σε λίγο.",
    "llm_misconfigured": "Ο βοηθός δεν είναι σωστά ρυθμισμένος. Ενημέρωσε τον διαχειριστή.",
    "llm_error": "Ο βοηθός αντιμετώπισε πρόβλημα. Δοκίμασε ξανά.",
    "refused": "Ο βοηθός δεν μπορεί να απαντήσει σε αυτό το αίτημα.",
    "truncated": "Η απάντηση κόπηκε πριν ολοκληρωθεί. Δοκίμασε μια πιο στοχευμένη ερώτηση.",
    "mcp_unavailable": "Δεν μπόρεσα να συνδεθώ με τα δεδομένα της πλατφόρμας. Δοκίμασε ξανά σε λίγο.",
}


def error_event(code: str) -> SseEvent:
    return SseEvent("error", {"code": code, "message": ERROR_MESSAGES.get(code, ERROR_MESSAGES["llm_error"])})


def _truncate(text: str) -> str:
    if len(text) <= MAX_TOOL_RESULT_CHARS:
        return text
    return text[:MAX_TOOL_RESULT_CHARS] + "\n[... το αποτέλεσμα περικόπηκε ...]"


def _summary(text: str) -> str:
    one_line = " ".join(text.split())
    return one_line if len(one_line) <= SUMMARY_CHARS else one_line[: SUMMARY_CHARS - 1] + "…"


async def run_agent(
    messages: list[ChatMessage],
    session: McpSession,
    role: Role,
    llm: LlmClient,
    settings: Settings,
) -> AsyncIterator[SseEvent]:
    tools = [
        {"name": t.name, "description": t.description, "input_schema": t.input_schema}
        for t in await session.list_tools()
    ]
    system = system_prompt(role)
    convo: list[dict[str, Any]] = [dict(m) for m in messages]
    input_tokens = output_tokens = 0

    for step in range(1, settings.max_steps + 1):
        end: TurnEnd | None = None
        try:
            async for ev in llm.stream_turn(
                system=system, messages=list(convo), tools=tools, max_tokens=settings.max_output_tokens
            ):
                if isinstance(ev, TextDelta):
                    yield SseEvent("text", {"delta": ev.text})
                else:
                    end = ev
        except LlmError as exc:
            yield error_event(exc.code)
            return
        if end is None:
            yield error_event("llm_error")
            return

        input_tokens += end.input_tokens
        output_tokens += end.output_tokens

        if end.stop_reason == "refusal":
            yield error_event("refused")
            return
        if end.stop_reason == "max_tokens" and end.tool_calls:
            # a cut-off tool input may parse as a valid partial object; never run it
            yield error_event("truncated")
            return
        if not end.tool_calls:
            yield SseEvent(
                "done", {"input_tokens": input_tokens, "output_tokens": output_tokens, "steps": step}
            )
            return

        convo.append({"role": "assistant", "content": end.content})
        results: list[dict[str, Any]] = []
        for call in end.tool_calls:
            yield SseEvent("tool_start", {"id": call.id, "name": call.name, "title": title_for(call.name)})
            try:
                outcome = await session.call_tool(call.name, call.input)
            except McpAuthError:
                yield error_event("unauthorized")
                return
            yield SseEvent(
                "tool_result",
                {"id": call.id, "status": "ok" if outcome.ok else "error", "summary": _summary(outcome.text)},
            )
            block: dict[str, Any] = {
                "type": "tool_result",
                "tool_use_id": call.id,
                "content": _truncate(outcome.text),
            }
            if not outcome.ok:
                block["is_error"] = True
            results.append(block)
        # all results of one assistant turn go back in a single user message
        convo.append({"role": "user", "content": results})

    yield error_event("max_steps")
