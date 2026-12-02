"""The assistant's memory: conversations and confirm actions, owned by the ErgoHub backend.

Every call carries the caller's JWT, so the backend decides what that user may see. Writes also need the
service key, which the browser never has.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Literal, Protocol
from urllib.parse import quote

import httpx

MessageKind = Literal["USER", "ASSISTANT", "ACTION_RESULT"]
# UNKNOWN: the tool call was cut off, so the change may or may not have happened
ActionOutcome = Literal["CONFIRMED", "FAILED", "UNKNOWN"]


@dataclass
class ActionRecord:
    id: str
    conversation_id: str | None
    tool: str
    title: str
    params: dict[str, Any]
    display: list[dict[str, str]]
    status: str
    expires_at: str
    result_summary: str | None
    result_entities: list[Any]


@dataclass
class StoredMessage:
    seq: int
    kind: MessageKind
    content: str
    tools: list[dict[str, Any]]
    action_id: str | None


@dataclass
class Conversation:
    id: str
    title: str
    messages: list[StoredMessage]
    actions: list[ActionRecord]


class MemoryError_(Exception):
    """Base class; the trailing underscore keeps the builtin MemoryError usable."""


class MemoryNotFound(MemoryError_):
    pass


class MemoryForbidden(MemoryError_):
    pass


class MemoryGone(MemoryError_):
    pass


class MemoryConflict(MemoryError_):
    pass


class MemoryUnavailable(MemoryError_):
    pass


class Memory(Protocol):
    async def create_conversation(self, token: str, title: str) -> str: ...

    async def get_conversation(self, token: str, cid: str) -> Conversation: ...

    async def add_message(
        self,
        token: str,
        cid: str,
        kind: MessageKind,
        content: str,
        tools: Sequence[dict[str, Any]] = (),
        action_id: str | None = None,
    ) -> int: ...

    async def update_message(
        self, token: str, cid: str, seq: int, content: str, tools: Sequence[dict[str, Any]]
    ) -> None: ...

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
    ) -> ActionRecord: ...

    async def claim_action(self, token: str, aid: str, approve: bool) -> ActionRecord: ...

    async def finish_action(
        self, token: str, aid: str, status: ActionOutcome, summary: str, entities: list[Any]
    ) -> ActionRecord: ...


_ERRORS: dict[int, type[MemoryError_]] = {
    403: MemoryForbidden,
    404: MemoryNotFound,
    409: MemoryConflict,
    410: MemoryGone,
}


def _segment(value: str) -> str:
    """Ids come from the browser: they must stay one path segment."""
    return quote(value, safe="").replace(".", "%2E")


def _action(data: dict[str, Any]) -> ActionRecord:
    return ActionRecord(
        id=data["id"],
        conversation_id=data.get("conversationId"),
        tool=data["tool"],
        title=data["title"],
        params=data.get("params") or {},
        display=data.get("display") or [],
        status=data["status"],
        expires_at=data["expiresAt"],
        result_summary=data.get("resultSummary"),
        result_entities=data.get("resultEntities") or [],
    )


class BackendMemory:
    def __init__(
        self, base_url: str, key: str, *, transport: httpx.AsyncBaseTransport | None = None, timeout: float = 10.0
    ) -> None:
        self._base = base_url.rstrip("/") + "/api/assistant"
        self._key = key
        self._transport = transport
        self._timeout = timeout

    async def _call(self, token: str, method: str, path: str, body: dict[str, Any] | None = None) -> Any:
        headers = {"Authorization": f"Bearer {token}", "X-Assistant-Key": self._key}
        try:
            async with httpx.AsyncClient(transport=self._transport, timeout=self._timeout) as client:
                response = await client.request(method, self._base + path, json=body, headers=headers)
        except httpx.HTTPError as exc:
            raise MemoryUnavailable(type(exc).__name__) from None
        if not response.is_success:
            # the status is enough: response bodies and headers stay out of exceptions and logs
            raise _ERRORS.get(response.status_code, MemoryUnavailable)(f"HTTP {response.status_code}")
        if response.status_code == 204:
            return None
        try:
            return response.json()
        except ValueError:
            raise MemoryUnavailable("invalid response") from None

    async def create_conversation(self, token: str, title: str) -> str:
        return (await self._call(token, "POST", "/conversations", {"title": title}))["id"]

    async def get_conversation(self, token: str, cid: str) -> Conversation:
        data = await self._call(token, "GET", f"/conversations/{_segment(cid)}")
        return Conversation(
            id=data["id"],
            title=data["title"],
            messages=[
                StoredMessage(m["seq"], m["kind"], m["content"], m.get("tools") or [], m.get("actionId"))
                for m in data.get("messages") or []
            ],
            actions=[_action(a) for a in data.get("actions") or []],
        )

    async def add_message(
        self,
        token: str,
        cid: str,
        kind: MessageKind,
        content: str,
        tools: Sequence[dict[str, Any]] = (),
        action_id: str | None = None,
    ) -> int:
        body = {"kind": kind, "content": content, "tools": list(tools), "actionId": action_id}
        return (await self._call(token, "POST", f"/conversations/{_segment(cid)}/messages", body))["seq"]

    async def update_message(
        self, token: str, cid: str, seq: int, content: str, tools: Sequence[dict[str, Any]]
    ) -> None:
        body = {"content": content, "tools": list(tools)}
        await self._call(token, "PUT", f"/conversations/{_segment(cid)}/messages/{int(seq)}", body)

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
        body = {
            "conversationId": cid,
            "messageSeq": message_seq,
            "tool": tool,
            "title": title,
            "params": params,
            "display": display,
            "toolUseId": tool_use_id,
        }
        return _action(await self._call(token, "POST", "/actions", body))

    async def claim_action(self, token: str, aid: str, approve: bool) -> ActionRecord:
        return _action(await self._call(token, "POST", f"/actions/{_segment(aid)}/claim", {"approve": approve}))

    async def finish_action(
        self, token: str, aid: str, status: ActionOutcome, summary: str, entities: list[Any]
    ) -> ActionRecord:
        body = {"status": status, "summary": summary, "entities": entities}
        return _action(await self._call(token, "POST", f"/actions/{_segment(aid)}/result", body))
