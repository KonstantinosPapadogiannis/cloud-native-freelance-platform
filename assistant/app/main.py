from __future__ import annotations

import json
import logging
import re
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import AbstractAsyncContextManager, aclosing, asynccontextmanager
from typing import Any
from uuid import UUID

import anyio
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.agent import SseEvent, describe_params, error_event, run_agent, summarize
from app.answer import Answer
from app.auth import Unauthenticated, bearer_token, caller_from_jwt
from app.cli_agent import LineSource, run_cli_agent
from app.cli_pool import CliPool
from app.entities import extract_entities
from app.history import to_model_messages
from app.limits import RateLimited, RateLimiter, audit
from app.llm import AnthropicLlm, LlmClient
from app.mcp_client import McpAuthError, McpError, McpSession, ToolOutcome, mcp_session
from app.memory import (
    ActionOutcome,
    ActionRecord,
    BackendMemory,
    Conversation,
    Memory,
    MemoryFailure,
    MemoryForbidden,
    MemoryGone,
    MemoryNotFound,
    StoredMessage,
)
from app.policy import is_allowed
from app.prompts import FOLLOWUP_NOTE, Role, parse_role
from app.scope import out_of_scope_reply
from app.settings import Settings
from app.streaming import ClosingStreamingResponse, relay
from app.titles import card_title_for, param_label

log = logging.getLogger(__name__)

McpOpener = Callable[[str, str], AbstractAsyncContextManager[McpSession]]
Emit = Callable[[SseEvent], Awaitable[None]]
TITLE_CHARS = 60
ROLE_REFUSED = "Η ενέργεια δεν επιτρέπεται για τον ρόλο σου."
NO_ANSWER = "Η υπηρεσία δεν απάντησε."
CUT_OFF = "Άγνωστο αποτέλεσμα: η σύνδεση με την υπηρεσία διακόπηκε. Έλεγξε αν έγινε η αλλαγή πριν τη ζητήσεις ξανά."
RESULT_LABELS = {"CONFIRMED": "ok", "FAILED": "error", "UNKNOWN": "unknown"}


ROUTE = re.compile(r"/[A-Za-z0-9/_.\-]{0,199}")


class ChatRequest(BaseModel):
    """One new message, or the follow-up of an action. History is the server's: anything else is dropped."""

    model_config = ConfigDict(extra="ignore")

    conversation_id: UUID | None = None
    message: str | None = Field(None, min_length=1, max_length=8000)
    after_action: str | None = Field(None, min_length=1, max_length=200)
    route_hint: str | None = None

    @field_validator("route_hint")
    @classmethod
    def _plain_path(cls, value: str | None) -> str | None:
        """The page is only a hint: anything but a plain path is dropped, never an error."""
        return value if value and ROUTE.fullmatch(value) else None

    @field_validator("message")
    @classmethod
    def _not_blank(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("message is blank")
        return value

    @model_validator(mode="after")
    def _one_kind_of_turn(self) -> ChatRequest:
        if (self.message is None) == (self.after_action is None):
            raise ValueError("exactly one of message and after_action is required")
        if self.after_action is not None and self.conversation_id is None:
            raise ValueError("after_action requires conversation_id")
        return self


class ConfirmRequest(BaseModel):
    id: str = Field(min_length=1, max_length=200)
    approve: bool = True


def _sse(event: SseEvent) -> str:
    return f"event: {event.event}\ndata: {json.dumps(event.data, ensure_ascii=False)}\n\n"


async def _verified_identity(session: McpSession) -> tuple[str, Role] | None:
    """Who the backend says the token belongs to. Limits and the audit log key on this,
    never on the JWT claims, because the signature is not verified in this service."""
    outcome = await session.call_tool("whoami", {})
    data = outcome.structured
    if not outcome.ok or not isinstance(data, dict):
        return None
    user = data.get("username")
    role = parse_role(str(data.get("role", "")))
    if not isinstance(user, str) or not user or role is None:
        return None
    return user, role


async def _project_title(session: McpSession, params: dict[str, Any]) -> str | None:
    """So that a card names the project and not only its id. None leaves the card with the id alone."""
    if "project_id" not in params:
        return None
    outcome = await session.call_tool("get_project", {"project_id": params["project_id"]})
    data = outcome.structured
    title = data.get("title") if outcome.ok and isinstance(data, dict) else None
    return title if isinstance(title, str) and title else None


def create_app(
    settings: Settings,
    *,
    llm: LlmClient | None = None,
    open_mcp: McpOpener = mcp_session,
    memory: Memory | None = None,
    limiter: RateLimiter | None = None,
    cli_lines: LineSource | None = None,
) -> FastAPI:
    pools: list[CliPool] = []

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            for live in pools:  # no `claude` process outlives the service
                await live.close_all()

    app = FastAPI(title="ErgoHub assistant", docs_url=None, redoc_url=None, lifespan=lifespan)
    app.state.settings = settings
    cli_pool = CliPool(settings) if settings.brain == "claude-cli" else None
    app.state.cli_pool = cli_pool
    if cli_pool is not None:
        pools.append(cli_pool)
    store: Memory = memory or BackendMemory(settings.backend_url, settings.assistant_internal_key.get_secret_value())
    limits: RateLimiter = limiter or RateLimiter(settings.rate_per_minute, settings.daily_limit)
    # one model client for the life of the service; None means the Claude Code CLI answers instead
    client: LlmClient | None = llm
    if client is None and settings.brain == "api":
        api_key = settings.anthropic_api_key
        assert api_key is not None, "Settings refuses brain=api without a key"
        client = AnthropicLlm(api_key.get_secret_value(), settings.model)

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    async def followup_available(token: str, cid: str, action_id: str) -> bool:
        """Only the outcome of a decided card that is still the last thing said, once."""
        try:
            conv = await store.get_conversation(token, cid)
        except (MemoryNotFound, MemoryForbidden):
            return False  # not the caller's: indistinguishable from nothing to report
        except MemoryFailure:
            raise HTTPException(status_code=503, detail="memory_unavailable") from None
        action = next((a for a in conv.actions if a.id == action_id), None)
        last = conv.messages[-1] if conv.messages else None
        return bool(
            action
            and action.status in ("CONFIRMED", "FAILED")
            and last
            and last.kind == "ACTION_RESULT"
            and last.action_id == action_id
        )

    @app.post("/assistant/chat")
    async def chat(body: ChatRequest, authorization: str | None = Header(default=None)):
        try:
            token = bearer_token(authorization)
            caller_from_jwt(token)  # cheap prefilter: shape and expiry only
        except Unauthenticated:
            raise HTTPException(status_code=401, detail="unauthenticated") from None
        if body.after_action is not None and not await followup_available(
            token, str(body.conversation_id), body.after_action
        ):
            raise HTTPException(status_code=409, detail="followup_not_available")

        async def answer_turn(emit: Emit, session: McpSession, user: str, role: Role) -> None:
            """Store the question, stream the answer, and store whatever of it was produced."""
            message = body.message or ""
            followup = body.after_action is not None
            if body.conversation_id is None:
                title = " ".join(message.split())[:TITLE_CHARS]
                cid = await store.create_conversation(token, title)
                conv = Conversation(cid, title, [], [])
                await emit(SseEvent("conversation", {"id": cid}))
            else:
                cid = str(body.conversation_id)
                conv = await store.get_conversation(token, cid)
            if not followup:  # the round after a card answers the stored result, not a new question
                asked = await store.add_message(token, cid, "USER", message)
                conv.messages.append(StoredMessage(asked, "USER", message, [], None))
            seq = await store.add_message(token, cid, "ASSISTANT", "")
            answer = Answer(store, token, cid, seq)

            async def propose(tool: str, params: dict[str, Any], tool_use_id: str) -> ActionRecord:
                shown = describe_params(params)
                if name := await _project_title(session, params):
                    shown.insert(0, {"label": param_label("title"), "value": name})
                return await store.create_action(
                    token, cid, seq, tool, card_title_for(tool), params, shown, tool_use_id
                )

            refusal = None if followup else out_of_scope_reply(message)
            if refusal is not None:  # obviously not about ErgoHub: no model, no retrieval, no tool
                agent = _refusal_events(refusal)
            elif client is None:
                extra = {"lines": cli_lines} if cli_lines else {}
                agent = run_cli_agent(
                    conv,
                    settings.mcp_url,
                    token,
                    role,
                    settings,
                    user=user,
                    propose=propose,
                    followup=followup,
                    route_hint=body.route_hint,
                    pool=cli_pool,
                    **extra,
                )
            else:
                agent = run_agent(
                    to_model_messages(conv, followup=FOLLOWUP_NOTE if followup else None),
                    session,
                    role,
                    client,
                    settings,
                    user=user,
                    propose=propose,
                    write_tools=not followup,
                    route_hint=body.route_hint,
                )
            try:
                async with aclosing(agent) as events:
                    async for event in events:
                        answer.add(event)
                        # stored before the browser hears that the turn ended, so a refresh finds it
                        if event.event in ("done", "error") and not await answer.save() and event.event == "done":
                            event = error_event("memory_unavailable")
                        await emit(event)
            finally:
                with anyio.CancelScope(shield=True):  # also when the client has already left
                    await answer.save()

        async def _refusal_events(text: str) -> AsyncIterator[SseEvent]:
            yield SseEvent("text", {"delta": text})
            yield SseEvent("done", {"input_tokens": 0, "output_tokens": 0, "steps": 0})

        async def produce(send: Callable[[str], Awaitable[None]]) -> None:
            async def emit(event: SseEvent) -> None:
                await send(_sse(event))

            try:
                async with open_mcp(settings.mcp_url, token) as session:
                    # The JWT signature is not checked here. Ask the backend (via the MCP) who the
                    # token belongs to, and trust only that answer, before any LLM work starts.
                    identity = await _verified_identity(session)
                    if identity is None:
                        await emit(error_event("unauthorized"))
                        return
                    user, role = identity
                    try:
                        limits.check(user)
                    except RateLimited as limited:
                        await emit(error_event("daily_limit" if limited.kind == "daily" else "rate_limited"))
                        return
                    # handled inside the session: what escapes it is reported as an MCP failure
                    try:
                        await answer_turn(emit, session, user, role)
                    except (MemoryNotFound, MemoryForbidden):
                        await emit(error_event("conversation_not_found"))
                    except MemoryFailure as exc:
                        log.warning("assistant memory failed: %s", type(exc).__name__)
                        await emit(error_event("memory_unavailable"))
            except McpAuthError:
                await emit(error_event("unauthorized"))
            except McpError:
                await emit(error_event("mcp_unavailable"))
            except Exception:
                log.exception("assistant stream failed")
                await emit(error_event("llm_error"))

        return ClosingStreamingResponse(
            relay(produce),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    async def note_result(token: str, action: ActionRecord, content: str) -> None:
        """Put the outcome in the conversation, so that later turns know about it."""
        if action.conversation_id is None:  # the conversation was deleted
            return
        try:
            await store.add_message(token, action.conversation_id, "ACTION_RESULT", content, action_id=action.id)
        except MemoryFailure as exc:
            log.error("action result was not added to the conversation: %s", type(exc).__name__)

    async def record_result(
        token: str, action: ActionRecord, status: ActionOutcome, summary: str, entities: list[Any]
    ) -> None:
        # the change may have run: the caller still gets its answer if the log cannot be written
        try:
            await store.finish_action(token, action.id, status, summary, entities)
        except MemoryFailure as exc:
            log.error("action result was not saved: %s", type(exc).__name__)
        await note_result(token, action, f"{RESULT_LABELS[status]}: {summary}")

    @app.post("/assistant/confirm")
    async def confirm(body: ConfirmRequest, authorization: str | None = Header(default=None)):
        try:
            token = bearer_token(authorization)
            caller_from_jwt(token)
        except Unauthenticated:
            raise HTTPException(status_code=401, detail="unauthenticated") from None

        async def decide(session: McpSession) -> dict[str, Any]:
            identity = await _verified_identity(session)
            if identity is None:
                raise HTTPException(status_code=401, detail="unauthenticated")
            user, role = identity
            try:
                action = await store.claim_action(token, body.id, body.approve)
            except MemoryNotFound:
                raise HTTPException(status_code=404, detail="not_found") from None
            except MemoryForbidden:
                raise HTTPException(status_code=403, detail="not_owner") from None
            except MemoryGone:
                raise HTTPException(status_code=410, detail="gone") from None
            except MemoryFailure:
                raise HTTPException(status_code=503, detail="memory_unavailable") from None
            if not body.approve:
                audit(user, action.tool, "cancelled", 0)
                await note_result(token, action, "cancelled")
                return {"status": "cancelled", "tool": action.tool, "summary": "", "entities": []}
            if not is_allowed(action.tool, role):
                audit(user, action.tool, "refused", 0)
                await record_result(token, action, "FAILED", ROLE_REFUSED, [])
                raise HTTPException(status_code=403, detail="tool_not_allowed")
            started = time.monotonic()
            outcome: ToolOutcome | None = None
            refused_token = False
            try:
                outcome = await session.call_tool(action.tool, action.params)
            except McpAuthError:
                refused_token = True  # the backend turned the token away, so the tool did not run
                raise
            except Exception:  # noqa: BLE001
                raise HTTPException(status_code=502, detail="mcp_unavailable") from None
            finally:
                if outcome is not None:
                    status = "confirmed" if outcome.ok else "error"
                else:
                    status = "error" if refused_token else "unknown"
                audit(user, action.tool, status, (time.monotonic() - started) * 1000)
                if outcome is None:  # a claimed card must not stay EXECUTING, even if this task is cancelled
                    with anyio.CancelScope(shield=True):
                        if refused_token:
                            await record_result(token, action, "FAILED", NO_ANSWER, [])
                        else:  # cut off mid-call: the change may have happened, so it is not called a failure
                            await record_result(token, action, "UNKNOWN", CUT_OFF, [])
            summary = summarize(outcome.text)
            entities = extract_entities(outcome.structured) if outcome.ok else []
            await record_result(token, action, "CONFIRMED" if outcome.ok else "FAILED", summary, entities)
            return {
                "status": "ok" if outcome.ok else "error",
                "tool": action.tool,
                "summary": summary,
                "entities": entities,
            }

        # raised after the session closes: what escapes it is reported as an MCP failure
        refused: HTTPException | None = None
        try:
            async with open_mcp(settings.mcp_url, token) as session:
                try:
                    return await decide(session)
                except HTTPException as exc:
                    refused = exc
        except McpAuthError:
            raise HTTPException(status_code=401, detail="unauthenticated") from None
        except McpError:
            raise HTTPException(status_code=502, detail="mcp_unavailable") from None
        raise refused

    return app


def build_default_app() -> FastAPI:
    return create_app(Settings())  # type: ignore[call-arg]
