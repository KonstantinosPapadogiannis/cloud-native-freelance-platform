"""In-memory stand-in for the backend's assistant memory, with the same rules (owner, claim, expiry)."""

from __future__ import annotations

import asyncio
import base64
import json
from collections.abc import Callable, Sequence
from copy import deepcopy
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from typing import Any

from app.agent import describe_params
from app.memory import (
    ActionOutcome,
    ActionRecord,
    Conversation,
    MemoryConflict,
    MemoryForbidden,
    MemoryGone,
    MemoryNotFound,
    StoredMessage,
)
from app.titles import card_title_for

TTL = timedelta(minutes=15)


def owner_of(token: str) -> str:
    """The backend reads the owner from the verified JWT: here its `sub`, or the token itself."""
    try:
        payload = token.split(".")[1]
        return json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["sub"]
    except (IndexError, KeyError, ValueError):
        return token


@dataclass
class _Action:
    owner: str
    record: ActionRecord
    message_seq: int
    tool_use_id: str


class Proposals:
    """The proposer an agent gets, without a conversation behind it: records what was proposed."""

    def __init__(self) -> None:
        self.created: list[tuple[str, dict[str, Any], str]] = []
        self.records: list[ActionRecord] = []

    async def __call__(self, tool: str, params: dict[str, Any], tool_use_id: str) -> ActionRecord:
        self.created.append((tool, deepcopy(params), tool_use_id))
        record = ActionRecord(
            f"a{len(self.created)}",
            "c",
            tool,
            card_title_for(tool),
            deepcopy(params),
            describe_params(params),
            "PENDING",
            (datetime.now(UTC) + TTL).isoformat(),
            None,
            [],
        )
        self.records.append(record)
        return deepcopy(record)


class FakeMemory:
    def __init__(self, clock: Callable[[], datetime] = lambda: datetime.now(UTC)) -> None:
        self.clock = clock
        self.owners: dict[str, str] = {}
        self.conversations: dict[str, Conversation] = {}
        self.actions: dict[str, _Action] = {}
        self._lock = asyncio.Lock()
        self._next = 0

    def _id(self) -> str:
        self._next += 1
        return f"00000000-0000-0000-0000-{self._next:012d}"

    def _owned(self, token: str, cid: str) -> Conversation:
        if self.owners.get(cid) != owner_of(token):
            raise MemoryNotFound(cid)
        return self.conversations[cid]

    def _view(self, action: _Action) -> ActionRecord:
        record = action.record
        if record.status == "PENDING" and datetime.fromisoformat(record.expires_at) <= self.clock():
            record = replace(record, status="EXPIRED")
        return deepcopy(record)

    async def create_conversation(self, token: str, title: str) -> str:
        cid = self._id()
        self.owners[cid] = owner_of(token)
        self.conversations[cid] = Conversation(cid, title[:60], [], [])
        return cid

    async def get_conversation(self, token: str, cid: str) -> Conversation:
        conv = self._owned(token, cid)
        actions = [self._view(a) for a in self.actions.values() if a.record.conversation_id == cid]
        return Conversation(conv.id, conv.title, deepcopy(conv.messages), actions)

    async def add_message(
        self,
        token: str,
        cid: str,
        kind: str,
        content: str,
        tools: Sequence[dict[str, Any]] = (),
        action_id: str | None = None,
    ) -> int:
        conv = self._owned(token, cid)
        seq = len(conv.messages) + 1
        conv.messages.append(StoredMessage(seq, kind, content, list(deepcopy(tools)), action_id))
        return seq

    async def update_message(
        self, token: str, cid: str, seq: int, content: str, tools: Sequence[dict[str, Any]]
    ) -> None:
        conv = self._owned(token, cid)
        message = next((m for m in conv.messages if m.seq == seq), None)
        if message is None:
            raise MemoryNotFound(str(seq))
        if message.kind != "ASSISTANT":
            raise MemoryConflict(str(seq))
        message.content, message.tools = content, list(deepcopy(tools))

    async def create_action(
        self,
        token: str,
        cid: str,
        message_seq: int,
        tool: str,
        title: str,
        params: dict[str, Any],
        display: list[dict[str, str]],
        tool_use_id: str,
    ) -> ActionRecord:
        self._owned(token, cid)
        aid = self._id()
        record = ActionRecord(
            aid,
            cid,
            tool,
            title,
            deepcopy(params),
            deepcopy(display),
            "PENDING",
            (self.clock() + TTL).isoformat(),
            None,
            [],
        )
        self.actions[aid] = _Action(owner_of(token), record, message_seq, tool_use_id)
        return deepcopy(record)

    async def claim_action(self, token: str, aid: str, approve: bool) -> ActionRecord:
        async with self._lock:
            action = self.actions.get(aid)
            if action is None:
                raise MemoryNotFound(aid)
            if action.owner != owner_of(token):
                raise MemoryForbidden(aid)
            await asyncio.sleep(0)  # let a competing claim run while the lock is held
            current = self._view(action).status
            if current != "PENDING":
                action.record.status = current
                raise MemoryGone(aid)
            action.record.status = "EXECUTING" if approve else "CANCELLED"
            return deepcopy(action.record)

    async def finish_action(
        self, token: str, aid: str, status: ActionOutcome, summary: str, entities: list[Any]
    ) -> ActionRecord:
        action = self.actions.get(aid)
        if action is None or action.owner != owner_of(token):
            raise MemoryNotFound(aid)
        if action.record.status != "EXECUTING":
            raise MemoryConflict(aid)
        record = action.record
        record.status = status
        record.result_summary, record.result_entities = summary, deepcopy(entities)
        return deepcopy(record)
