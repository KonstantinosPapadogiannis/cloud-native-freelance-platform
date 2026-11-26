from __future__ import annotations

import json
import logging
import time
from contextlib import AbstractAsyncContextManager
from typing import AsyncIterator, Callable, Literal

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agent import SseEvent, _summary, error_event, run_agent
from app.cli_agent import LineSource, run_cli_agent
from app.entities import extract_entities
from app.auth import Unauthenticated, bearer_token, caller_from_jwt
from app.limits import RateLimited, RateLimiter, audit
from app.llm import AnthropicLlm, LlmClient
from app.pending import AlreadyUsed, Expired, NotFound, NotOwner, PendingStore
from app.policy import is_allowed
from app.prompts import Role
from app.mcp_client import McpAuthError, McpError, McpSession, mcp_session
from app.settings import Settings

log = logging.getLogger(__name__)

McpOpener = Callable[[str, str], AbstractAsyncContextManager[McpSession]]


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    messages: list[ChatTurn] = Field(min_length=1, max_length=50)


class ConfirmRequest(BaseModel):
    id: str = Field(min_length=1, max_length=200)
    approve: bool = True


def _sse(event: SseEvent) -> str:
    return f"event: {event.event}\ndata: {json.dumps(event.data, ensure_ascii=False)}\n\n"


async def _verified_identity(session: McpSession) -> tuple[str, Role] | None:
    """Who the backend says the token belongs to. Limits and pending actions key on this,
    never on the JWT claims, because the signature is not verified in this service."""
    outcome = await session.call_tool("whoami", {})
    data = outcome.structured
    if not outcome.ok or not isinstance(data, dict):
        return None
    user = data.get("username")
    role = str(data.get("role", "")).removeprefix("ROLE_").upper()
    if not isinstance(user, str) or not user or role not in ("ADMIN", "CLIENT", "FREELANCER"):
        return None
    return user, role  # type: ignore[return-value]


def create_app(
    settings: Settings | None = None,
    *,
    llm: LlmClient | None = None,
    open_mcp: McpOpener = mcp_session,
    pending: PendingStore | None = None,
    limiter: RateLimiter | None = None,
    cli_lines: LineSource | None = None,
) -> FastAPI:
    app = FastAPI(title="ErgoHub assistant", docs_url=None, redoc_url=None)
    app.state.settings = settings
    if settings is not None:
        pending = pending or PendingStore(settings.pending_ttl_seconds)
        limiter = limiter or RateLimiter(settings.rate_per_minute, settings.daily_limit)

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/assistant/chat")
    async def chat(body: ChatRequest, authorization: str | None = Header(default=None)):
        assert settings is not None, "chat requires settings"
        try:
            token = bearer_token(authorization)
            caller_from_jwt(token)  # cheap prefilter: shape and expiry only
        except Unauthenticated:
            raise HTTPException(status_code=401, detail="unauthenticated") from None
        if body.messages[-1].role != "user":
            raise HTTPException(status_code=422, detail="last message must be from the user")

        use_cli = settings.brain == "claude-cli" and llm is None
        client = None if use_cli else llm or AnthropicLlm(settings.anthropic_api_key.get_secret_value(), settings.model)
        history = [{"role": m.role, "content": m.content} for m in body.messages]

        async def stream() -> AsyncIterator[str]:
            try:
                async with open_mcp(settings.mcp_url, token) as session:
                    # The JWT signature is not checked here. Ask the backend (via the MCP) who the
                    # token belongs to, and trust only that answer, before any LLM work starts.
                    identity = await _verified_identity(session)
                    if identity is None:
                        yield _sse(error_event("unauthorized"))
                        return
                    user, role = identity
                    try:
                        limiter.check(user)
                    except RateLimited as limited:
                        yield _sse(error_event("daily_limit" if limited.kind == "daily" else "rate_limited"))
                        return
                    if use_cli:
                        extra = {"lines": cli_lines} if cli_lines else {}
                        async for event in run_cli_agent(
                            history, settings.mcp_url, token, role, settings, user=user, pending=pending, **extra
                        ):
                            yield _sse(event)
                        return
                    async for event in run_agent(history, session, role, client, settings, user=user, pending=pending):
                        yield _sse(event)
            except McpAuthError:
                yield _sse(error_event("unauthorized"))
            except McpError:
                yield _sse(error_event("mcp_unavailable"))
            except Exception:  # noqa: BLE001 - never leak a stack trace into the stream
                log.exception("assistant stream failed")
                yield _sse(error_event("llm_error"))

        return StreamingResponse(
            stream(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    @app.post("/assistant/confirm")
    async def confirm(body: ConfirmRequest, authorization: str | None = Header(default=None)):
        assert settings is not None, "confirm requires settings"
        try:
            token = bearer_token(authorization)
            caller_from_jwt(token)
        except Unauthenticated:
            raise HTTPException(status_code=401, detail="unauthenticated") from None
        try:
            async with open_mcp(settings.mcp_url, token) as session:
                identity = await _verified_identity(session)
                if identity is None:
                    raise HTTPException(status_code=401, detail="unauthenticated")
                user, role = identity
                try:
                    action = pending.consume(body.id, user)
                except NotFound:
                    raise HTTPException(status_code=404, detail="not_found") from None
                except NotOwner:
                    raise HTTPException(status_code=403, detail="not_owner") from None
                except (Expired, AlreadyUsed):
                    raise HTTPException(status_code=410, detail="gone") from None
                if not body.approve:
                    audit(user, action.tool, "cancelled", 0)
                    return {"status": "cancelled", "tool": action.tool, "summary": "", "entities": []}
                if not is_allowed(action.tool, role):
                    audit(user, action.tool, "refused", 0)
                    raise HTTPException(status_code=403, detail="tool_not_allowed")
                started = time.monotonic()
                outcome = await session.call_tool(action.tool, action.params)
                audit(user, action.tool, "confirmed" if outcome.ok else "error", (time.monotonic() - started) * 1000)
                return {
                    "status": "ok" if outcome.ok else "error",
                    "tool": action.tool,
                    "summary": _summary(outcome.text),
                    "entities": extract_entities(outcome.structured) if outcome.ok else [],
                }
        except McpAuthError:
            raise HTTPException(status_code=401, detail="unauthenticated") from None
        except McpError:
            raise HTTPException(status_code=502, detail="mcp_unavailable") from None

    return app


def build_default_app() -> FastAPI:
    return create_app(Settings())  # type: ignore[call-arg]
