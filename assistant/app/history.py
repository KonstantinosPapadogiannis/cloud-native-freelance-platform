"""Turns a stored conversation into what the model reads. The server's copy is the only history there is."""

from __future__ import annotations

import re

from app.memory import Conversation, MessageKind

HISTORY_LIMIT = 40
RESULT_LABEL = "Αποτέλεσμα ενέργειας"
_LABELS: dict[str, str] = {"USER": "Χρήστης", "ASSISTANT": "Βοηθός", "ACTION_RESULT": RESULT_LABEL}
# the "<" of anything that reads as an opening or closing action_result tag
_RESULT_TAG = re.compile(r"<(?=\s*/?\s*action_result)", re.IGNORECASE)


def _neutral(text: str) -> str:
    """Stored text (typed, or returned by a tool) must not open or close the result delimiter."""
    return _RESULT_TAG.sub("‹", text)


def _entries(conv: Conversation, limit: int) -> list[tuple[MessageKind, str]]:
    actions = {a.id: a for a in conv.actions}
    entries: list[tuple[MessageKind, str]] = []
    for message in conv.messages:
        text = message.content
        if message.kind == "ACTION_RESULT":
            action = actions.get(message.action_id or "")
            if action is not None:
                text = f"{action.tool} {action.status}: {action.result_summary or text}"
            text = " ".join(text.split())
        if text.strip():  # an answer that never produced text carries nothing
            entries.append((message.kind, _neutral(text)))
    return entries[-limit:]


def to_model_messages(
    conv: Conversation, limit: int = HISTORY_LIMIT, followup: str | None = None
) -> list[dict[str, str]]:
    """Alternating user/assistant messages for the Messages API, starting with the user.
    `followup` is an extra user turn after the history (the round after a confirmed card)."""
    messages: list[dict[str, str]] = []
    entries = _entries(conv, limit)
    if followup:
        entries.append(("USER", followup))
    for kind, text in entries:
        role = "assistant" if kind == "ASSISTANT" else "user"
        if kind == "ACTION_RESULT":
            text = f"<action_result>{text}</action_result>"
        if messages and messages[-1]["role"] == role:
            messages[-1]["content"] += f"\n\n{text}"
        elif messages or role == "user":
            messages.append({"role": role, "content": text})
    return messages


def to_transcript(conv: Conversation, limit: int = HISTORY_LIMIT, followup: str | None = None) -> str:
    """The CLI takes one prompt: earlier turns become a transcript, the last user turn is the question
    (the `followup` note, when there is one: the whole history is then transcript)."""
    entries = _entries(conv, limit)
    if followup:
        entries.append(("USER", followup))
    *earlier, (_, question) = entries
    if not earlier:
        return question
    # continuation lines are indented, so no entry can start a line that reads as another speaker
    lines = [f"{_LABELS[kind]}: " + "\n  ".join(text.splitlines()) for kind, text in earlier]
    return "Προηγούμενη συζήτηση:\n" + "\n".join(lines) + f"\n\nΝέα ερώτηση του χρήστη:\n{question}"


def to_turn(conv: Conversation, limit: int = HISTORY_LIMIT, followup: str | None = None) -> str:
    """What a live CLI process, which already knows the earlier turns, still has to be told:
    everything stored after its last answer (the new question, results of confirmed cards)."""
    entries = _entries(conv, limit)
    if followup:
        entries.append(("USER", followup))
    start = max((i + 1 for i, (kind, _) in enumerate(entries) if kind == "ASSISTANT"), default=0)
    parts = [f"{RESULT_LABEL}: {text}" if kind == "ACTION_RESULT" else text for kind, text in entries[start:]]
    return "\n\n".join(parts)
