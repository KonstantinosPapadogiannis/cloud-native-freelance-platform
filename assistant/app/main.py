from __future__ import annotations

import json
import logging
from contextlib import AbstractAsyncContextManager
from typing import AsyncIterator, Callable, Literal

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agent import SseEvent, error_event, run_agent
from app.auth import Unauthenticated, bearer_token, caller_from_jwt
from app.llm import AnthropicLlm, LlmClient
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


def _sse(event: SseEvent) -> str:
    return f"event: {event.event}\ndata: {json.dumps(event.data, ensure_ascii=False)}\n\n"


async def _verified_role(session: McpSession) -> Role | None:
    outcome = await session.call_tool("whoami", {})
    data = outcome.structured
    if not outcome.ok or not isinstance(data, dict):
        return None
    role = str(data.get("role", "")).removeprefix("ROLE_").upper()
    return role if role in ("ADMIN", "CLIENT", "FREELANCER") else None  # type: ignore[return-value]


def create_app(
    settings: Settings | None = None,
    *,
    llm: LlmClient | None = None,
    open_mcp: McpOpener = mcp_session,
) -> FastAPI:
    app = FastAPI(title="ErgoHub assistant", docs_url=None, redoc_url=None)
    app.state.settings = settings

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

        client = llm or AnthropicLlm(settings.anthropic_api_key.get_secret_value(), settings.model)
        history = [{"role": m.role, "content": m.content} for m in body.messages]

        async def stream() -> AsyncIterator[str]:
            try:
                async with open_mcp(settings.mcp_url, token) as session:
                    # The JWT signature is not checked here. Ask the backend (via the MCP) who the
                    # token belongs to, and trust only that answer, before any LLM work starts.
                    role = await _verified_role(session)
                    if role is None:
                        yield _sse(error_event("unauthorized"))
                        return
                    async for event in run_agent(history, session, role, client, settings):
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

    return app


def build_default_app() -> FastAPI:
    return create_app(Settings())  # type: ignore[call-arg]
