"""Claude tool-use loop that turns a conversation into a stream of SSE events.

Event contract (one `event:` name per type, JSON data):
  conversation {id}   (first event of a new conversation; sent by the route, not by the loop)
  text         {delta}
  tool_start   {id, name, title}
  tool_result  {id, status: "ok" | "error", summary, entities}
  citations    {items: [{slug, version, clauseId, title, url}], dropped, uncited}   (only after a rule tool; before done)
  done         {input_tokens, output_tokens, steps}
  error        {code, message}
  confirm      {id, tool, title, params: [{label, value}], expires_at}   (write tool proposed, not executed)
Write tools never run here: they become pending actions executed by POST /assistant/confirm.
"""

from __future__ import annotations

import logging
import math
import re
import time
from collections.abc import AsyncGenerator, Awaitable, Callable
from contextlib import aclosing
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any

from app.citations import Citations
from app.entities import extract_entities
from app.limits import audit
from app.llm import LlmClient, LlmError, TextDelta, TurnEnd
from app.mcp_client import McpAuthError, McpSession
from app.memory import ActionRecord
from app.policy import is_allowed, is_write, tools_for_role
from app.prompts import Role, system_prompt, today
from app.settings import Settings
from app.titles import param_label, title_for, value_label

log = logging.getLogger(__name__)

MAX_TOOL_RESULT_CHARS = 12_000
SUMMARY_CHARS = 160
PARAM_DISPLAY_CHARS = 4000  # write params are shown in full; longer ones are refused, never truncated
DATA_OPEN, DATA_CLOSE = "<untrusted_data>", "</untrusted_data>"
AWAITING_CONFIRMATION = (
    "Η ενέργεια δεν έχει εκτελεστεί. Περιμένει επιβεβαίωση από τον χρήστη στην κάρτα. "
    "Πες του σύντομα τι θα γίνει και περίμενε."
)
PARAMS_TOO_LONG = "params_too_long: ένα πεδίο είναι υπερβολικά μεγάλο για επιβεβαίωση. Σύντομεψέ το."
_MONTHS = (
    "Ιανουαρίου Φεβρουαρίου Μαρτίου Απριλίου Μαΐου Ιουνίου "
    "Ιουλίου Αυγούστου Σεπτεμβρίου Οκτωβρίου Νοεμβρίου Δεκεμβρίου"
).split()
MAX_CARDS = 3  # confirm cards per answer, so a runaway answer cannot flood the panel
TOO_MANY_CARDS = (
    f"too_many_actions: έως {MAX_CARDS} ενέργειες σε μία απάντηση. "
    "Πες στον χρήστη να επιβεβαιώσει αυτές και να ζητήσει ξανά τις υπόλοιπες."
)
NOT_ALLOWED = "tool_not_allowed: το εργαλείο δεν είναι διαθέσιμο για τον ρόλο του χρήστη."


# (tool, params, tool_use_id) -> the stored action behind a confirm card
Proposer = Callable[[str, dict[str, Any], str], Awaitable[ActionRecord]]


@dataclass(frozen=True)
class SseEvent:
    event: str
    data: dict[str, Any]


ERROR_MESSAGES: dict[str, str] = {
    "max_steps": "Η ερώτηση χρειάστηκε περισσότερα βήματα από το επιτρεπτό όριο. Δοκίμασε να τη χωρίσεις σε μικρότερα κομμάτια.",
    "rate_limited": "Έστειλες πολλά μηνύματα σε λίγο χρόνο. Περίμενε λίγο και δοκίμασε ξανά.",
    "daily_limit": "Έφτασες το ημερήσιο όριο ερωτήσεων προς τον βοηθό. Δοκίμασε ξανά αύριο.",
    "unauthorized": "Η συνεδρία σου έληξε. Συνδέσου ξανά για να συνεχίσεις.",
    "llm_rate_limited": "Ο βοηθός έχει πολλές αιτήσεις αυτή τη στιγμή. Δοκίμασε ξανά σε λίγο.",
    "llm_unavailable": "Ο βοηθός δεν είναι διαθέσιμος προσωρινά. Δοκίμασε ξανά σε λίγο.",
    "llm_misconfigured": "Ο βοηθός δεν είναι σωστά ρυθμισμένος. Ενημέρωσε τον διαχειριστή.",
    "llm_error": "Ο βοηθός αντιμετώπισε πρόβλημα. Δοκίμασε ξανά.",
    "refused": "Ο βοηθός δεν μπορεί να απαντήσει σε αυτό το αίτημα.",
    "truncated": "Η απάντηση κόπηκε πριν ολοκληρωθεί. Δοκίμασε μια πιο στοχευμένη ερώτηση.",
    "mcp_unavailable": "Δεν μπόρεσα να συνδεθώ με τα δεδομένα της πλατφόρμας. Δοκίμασε ξανά σε λίγο.",
    "conversation_not_found": "Αυτή η συζήτηση δεν υπάρχει πια. Ξεκίνα μια νέα.",
    "memory_unavailable": "Δεν μπόρεσα να αποθηκεύσω τη συζήτηση. Δοκίμασε ξανά σε λίγο.",
}


def error_event(code: str) -> SseEvent:
    return SseEvent("error", {"code": code, "message": ERROR_MESSAGES.get(code, ERROR_MESSAGES["llm_error"])})


def _truncate(text: str) -> str:
    if len(text) <= MAX_TOOL_RESULT_CHARS:
        return text
    return text[:MAX_TOOL_RESULT_CHARS] + "\n[... το αποτέλεσμα περικόπηκε ...]"


def _error_result(call_id: str, content: str) -> dict[str, Any]:
    return {"type": "tool_result", "tool_use_id": call_id, "content": content, "is_error": True}


def _wrap_untrusted(text: str) -> str:
    """Tool output carries text written by other users: delimit it so it reads as data."""
    safe = text.replace(DATA_CLOSE, "</untrusted_data_>")
    return f"{DATA_OPEN}\n{safe}\n{DATA_CLOSE}"


def _display(key: str, value: Any) -> str:
    if isinstance(value, bool):
        return "Ναι" if value else "Όχι"
    if key == "budget" and isinstance(value, (int, float)) and math.isfinite(value):
        # exact, never rounded: what the user confirms must be what runs
        shown = format(Decimal(str(value)), "f")
        return f"{shown.removesuffix('.0')} €"
    if key == "deadline" and isinstance(value, str):
        return _greek_date(value)
    return value_label(key, str(value))


def _greek_date(value: str) -> str:
    """2027-01-31 as the pages write it; anything else is shown as it is."""
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return value
    try:
        day = date.fromisoformat(value)
    except ValueError:
        return value
    return f"{day.day} {_MONTHS[day.month - 1]} {day.year}"


def describe_params(params: dict[str, Any]) -> list[dict[str, str]]:
    return [{"label": param_label(str(key)), "value": _display(str(key), value)} for key, value in params.items()]


def confirm_event(action: ActionRecord) -> SseEvent:
    """The card the user approves, as stored. Shared by the API and the CLI brains."""
    return SseEvent(
        "confirm",
        {
            "id": action.id,
            "tool": action.tool,
            "title": action.title,
            "params": action.display,
            "expires_at": action.expires_at,
        },
    )


def fits_display(params: dict[str, Any]) -> bool:
    return all(len(str(v)) <= PARAM_DISPLAY_CHARS for v in params.values())


def summarize(text: str) -> str:
    one_line = " ".join(text.split())
    return one_line if len(one_line) <= SUMMARY_CHARS else one_line[: SUMMARY_CHARS - 1] + "…"


def with_route_hint(tool: str, params: dict[str, Any], route_hint: str | None) -> dict[str, Any]:
    """The page the user is on goes to search_knowledge from the panel, never from the model's own guess."""
    if tool != "search_knowledge":
        return params
    out = {k: v for k, v in params.items() if k != "route_hint"}
    return {**out, "route_hint": route_hint} if route_hint else out


def _without_route_hint(tool: str, schema: dict[str, Any]) -> dict[str, Any]:
    """The model does not choose the page: the loop adds it (see with_route_hint)."""
    props = schema.get("properties")
    if tool != "search_knowledge" or not isinstance(props, dict) or "route_hint" not in props:
        return schema
    return {**schema, "properties": {k: v for k, v in props.items() if k != "route_hint"}}


def audit_citations(user: str, data: dict[str, Any], leaked: int) -> None:
    """One audit line per answer that used the rules: how many ids were dropped, whether it was uncited."""
    audit(user, "citations", f"cited={len(data['items'])} dropped={data['dropped']} uncited={data['uncited']} leaked_tags={leaked}", 0)


async def run_agent(
    history: list[dict[str, str]],
    session: McpSession,
    role: Role,
    llm: LlmClient,
    settings: Settings,
    *,
    user: str,
    propose: Proposer | None,
    write_tools: bool = True,
    route_hint: str | None = None,
) -> AsyncGenerator[SseEvent, None]:
    """`write_tools=False` (the round after a confirmed card): read tools only; a write call the
    model makes anyway gets an error back, never a card."""
    tools = [
        {"name": t.name, "description": t.description, "input_schema": _without_route_hint(t.name, t.input_schema)}
        for t in tools_for_role(role, await session.list_tools())
        if write_tools or not is_write(t.name)
    ]
    system = system_prompt(role, today())
    convo: list[dict[str, Any]] = [dict(m) for m in history]
    input_tokens = output_tokens = 0
    cards = 0
    citations = Citations()

    for step in range(1, settings.max_steps + 1):
        end: TurnEnd | None = None
        try:
            # closed with us: a client that left must not keep the model streaming
            async with aclosing(
                llm.stream_turn(system=system, messages=list(convo), tools=tools, max_tokens=settings.max_output_tokens)
            ) as stream:
                async for ev in stream:
                    if isinstance(ev, TextDelta):
                        citations.add_text(ev.text)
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
            if (cited := citations.data()) is not None:
                audit_citations(user, cited, citations.leaked)
                yield SseEvent("citations", cited)
            yield SseEvent("done", {"input_tokens": input_tokens, "output_tokens": output_tokens, "steps": step})
            return

        convo.append({"role": "assistant", "content": end.content})
        results: list[dict[str, Any]] = []
        for call in end.tool_calls:
            if not is_allowed(call.name, role):
                audit(user, call.name, "refused", 0)
                results.append(_error_result(call.id, NOT_ALLOWED))
                continue
            if is_write(call.name):
                if propose is None or not write_tools:
                    audit(user, call.name, "refused" if write_tools else "refused_followup", 0)
                    results.append(_error_result(call.id, NOT_ALLOWED))
                    continue
                if not fits_display(call.input):
                    # what the user confirms must be exactly what runs: never show a shortened copy
                    audit(user, call.name, "refused", 0)
                    results.append(_error_result(call.id, PARAMS_TOO_LONG))
                    continue
                if cards >= MAX_CARDS:
                    audit(user, call.name, "refused", 0)
                    results.append(_error_result(call.id, TOO_MANY_CARDS))
                    continue
                action = await propose(call.name, call.input, call.id)
                cards += 1
                audit(user, call.name, "pending", 0)
                yield confirm_event(action)
                results.append({"type": "tool_result", "tool_use_id": call.id, "content": AWAITING_CONFIRMATION})
                continue
            yield SseEvent("tool_start", {"id": call.id, "name": call.name, "title": title_for(call.name)})
            started = time.monotonic()
            try:
                outcome = await session.call_tool(call.name, with_route_hint(call.name, call.input, route_hint))
            except McpAuthError:
                audit(user, call.name, "unauthorized", (time.monotonic() - started) * 1000)
                yield error_event("unauthorized")
                return
            audit(user, call.name, "ok" if outcome.ok else "error", (time.monotonic() - started) * 1000)
            if outcome.ok:
                citations.observe(call.name, outcome.structured)
            yield SseEvent(
                "tool_result",
                {
                    "id": call.id,
                    "status": "ok" if outcome.ok else "error",
                    "summary": summarize(outcome.text),
                    "entities": extract_entities(outcome.structured) if outcome.ok else [],
                },
            )
            block: dict[str, Any] = {
                "type": "tool_result",
                "tool_use_id": call.id,
                "content": _wrap_untrusted(_truncate(outcome.text)),
            }
            if not outcome.ok:
                block["is_error"] = True
            results.append(block)
        # all results of one assistant turn go back in a single user message
        convo.append({"role": "user", "content": results})

    yield error_event("max_steps")
