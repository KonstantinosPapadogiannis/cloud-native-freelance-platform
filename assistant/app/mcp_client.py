"""Per-request MCP session that acts as the signed-in user.

The caller's JWT is used only to build the HTTP client's headers inside
`mcp_session`; it is not stored on the session object, in module state or in logs.
"""
from __future__ import annotations

import json
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any

from mcp import ClientSession
from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client
from mcp.types import PaginatedRequestParams, TextContent

log = logging.getLogger(__name__)


class McpAuthError(Exception):
    """The MCP server (or the backend behind it) rejected the caller's token."""


class McpError(Exception):
    """Transport or protocol failure talking to the MCP server."""


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    input_schema: dict[str, Any]


@dataclass(frozen=True)
class ToolOutcome:
    ok: bool
    text: str
    structured: Any = None


def _is_unauthorized(exc: BaseException) -> bool:
    """True when the exception (or any grouped/chained cause) is an HTTP 401/403."""
    seen: set[int] = set()
    stack: list[BaseException] = [exc]
    while stack:
        e = stack.pop()
        if id(e) in seen:
            continue
        seen.add(id(e))
        response = getattr(e, "response", None)
        if getattr(response, "status_code", None) in (401, 403):
            return True
        stack.extend(getattr(e, "exceptions", ()) or ())
        if e.__cause__:
            stack.append(e.__cause__)
        if e.__context__:
            stack.append(e.__context__)
    return False


class _AuthWatch:
    """Remembers whether the MCP endpoint answered 401/403 (the SDK hides the status)."""

    def __init__(self) -> None:
        self.rejected = False

    async def on_response(self, response: Any) -> None:
        if response.status_code in (401, 403):
            self.rejected = True


class McpSession:
    def __init__(self, session: ClientSession, watch: _AuthWatch) -> None:
        self._session = session
        self._watch = watch

    async def list_tools(self) -> list[ToolSpec]:
        specs: list[ToolSpec] = []
        cursor: str | None = None
        while True:
            params = PaginatedRequestParams(cursor=cursor) if cursor else None
            result = await self._session.list_tools(params=params)
            specs.extend(
                ToolSpec(t.name, t.description or "", dict(t.input_schema or {"type": "object"}))
                for t in result.tools
            )
            cursor = result.next_cursor
            if not cursor:
                return specs

    async def call_tool(self, name: str, args: dict[str, Any]) -> ToolOutcome:
        try:
            result = await self._session.call_tool(name, args)
        except Exception as exc:  # noqa: BLE001 - surfaced as an error outcome, never raised mid-loop
            if self._watch.rejected or _is_unauthorized(exc):
                raise McpAuthError("token rejected") from None
            log.warning("mcp tool %s failed: %s", name, type(exc).__name__)
            return ToolOutcome(False, "Το εργαλείο απέτυχε.")
        text = "\n".join(c.text for c in result.content if isinstance(c, TextContent))
        structured = result.structured_content
        if structured is None and text:
            try:
                structured = json.loads(text)
            except ValueError:
                structured = None
        return ToolOutcome(not result.is_error, text, structured)


@asynccontextmanager
async def mcp_session(url: str, token: str) -> AsyncIterator[McpSession]:
    watch = _AuthWatch()
    try:
        async with create_mcp_http_client(headers={"Authorization": f"Bearer {token}"}) as http:
            http.event_hooks["response"].append(watch.on_response)
            async with streamable_http_client(url, http_client=http) as streams:
                read, write = streams[0], streams[1]
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    yield McpSession(session, watch)
    except McpAuthError:
        raise
    except BaseException as exc:
        if isinstance(exc, (KeyboardInterrupt, SystemExit)):
            raise
        if watch.rejected or _is_unauthorized(exc):
            raise McpAuthError("token rejected") from None
        if isinstance(exc, Exception):
            log.warning("mcp session failed: %s", type(exc).__name__)
            raise McpError("mcp unavailable") from None
        raise
