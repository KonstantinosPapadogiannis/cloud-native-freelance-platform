"""The assistant message being streamed, and how it reaches the backend memory."""

from __future__ import annotations

import logging
from typing import Any

from app.agent import SseEvent
from app.memory import Memory, MemoryFailure

log = logging.getLogger(__name__)


class Answer:
    def __init__(self, memory: Memory, token: str, cid: str, seq: int) -> None:
        self._memory, self._token, self._cid, self._seq = memory, token, cid, seq
        self._text: list[str] = []
        self._chips: dict[str, dict[str, Any]] = {}
        self._citations: dict[str, Any] | None = None
        self._dirty = False

    def add(self, event: SseEvent) -> None:
        data = event.data
        if event.event == "text":
            self._text.append(data["delta"])
        elif event.event == "tool_start":
            self._chips[data["id"]] = {**data, "status": "running", "summary": "", "entities": []}
        elif event.event == "tool_result" and data["id"] in self._chips:
            self._chips[data["id"]].update(data)
        elif event.event == "citations":
            self._citations = data
        else:
            return
        self._dirty = True

    async def save(self) -> bool:
        """Store what was streamed so far. False when the backend did not take it."""
        if not self._dirty:
            return True
        # a tool still running when the answer is saved will never report back
        chips = [{**c, "status": "cancelled"} if c["status"] == "running" else c for c in self._chips.values()]
        if self._citations and self._citations["items"]:
            # kept with the tool chips: the stored message has no other free-form field
            chips.append(
                {"id": "citations", "name": "citations", "title": "", "status": "ok", "citations": self._citations["items"]}
            )
        try:
            await self._memory.update_message(self._token, self._cid, self._seq, "".join(self._text), chips)
        except MemoryFailure as exc:
            log.warning("assistant answer was not saved: %s", type(exc).__name__)
            return False
        self._dirty = False
        return True
