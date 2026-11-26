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


def to_model_messages(conv: Conversation, limit: int = HISTORY_LIMIT) -> list[dict[str, str]]:
    """Alternating user/assistant messages for the Messages API, starting with the user."""
    messages: list[dict[str, str]] = []
    for kind, text in _entries(conv, limit):
        role = "assistant" if kind == "ASSISTANT" else "user"
        if kind == "ACTION_RESULT":
            text = f"<action_result>{text}</action_result>"
        if messages and messages[-1]["role"] == role:
            messages[-1]["content"] += f"\n\n{text}"
        elif messages or role == "user":
            messages.append({"role": role, "content": text})
    return messages


def to_transcript(conv: Conversation, limit: int = HISTORY_LIMIT) -> str:
    """The CLI takes one prompt: earlier turns become a transcript, the last user turn is the question."""
    *earlier, (_, question) = _entries(conv, limit)
    if not earlier:
        return question
    # continuation lines are indented, so no entry can start a line that reads as another speaker
    lines = [f"{_LABELS[kind]}: " + "\n  ".join(text.splitlines()) for kind, text in earlier]
    return "Προηγούμενη συζήτηση:\n" + "\n".join(lines) + f"\n\nΝέα ερώτηση του χρήστη:\n{question}"
