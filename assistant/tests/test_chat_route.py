from __future__ import annotations

import base64
import json
import time
from contextlib import asynccontextmanager

import httpx
import pytest

from app.llm import TextDelta, TurnEnd
from app.main import create_app
from app.mcp_client import McpAuthError, ToolSpec
from app.settings import Settings


def jwt(exp_offset: int = 3600, role: str = "ROLE_CLIENT", sub: str = "alice") -> str:
    def b64(d: dict) -> str:
        return base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()

    return f"{b64({'alg': 'HS256'})}.{b64({'sub': sub, 'role': role, 'exp': int(time.time()) + exp_offset})}.sig"


class OneShotLlm:
    def __init__(self) -> None:
        self.system = ""

    async def stream_turn(self, *, system, messages, tools, max_tokens):
        self.system = system
        yield TextDelta("Γεια")
        yield TurnEnd([{"type": "text", "text": "Γεια"}], [], "end_turn", 3, 1)


class StubSession:
    async def list_tools(self):
        return [ToolSpec("whoami", "who", {"type": "object"})]

    async def call_tool(self, name, args):  # pragma: no cover - not reached
        raise AssertionError


def make_client(llm=None, opener=None):
    settings = Settings(anthropic_api_key="sk-test", mcp_url="http://mcp")  # type: ignore[arg-type]
    seen: dict[str, str] = {}

    @asynccontextmanager
    async def default_opener(url: str, token: str):
        seen["token"] = token
        yield StubSession()

    app = create_app(settings, llm=llm or OneShotLlm(), open_mcp=opener or default_opener)
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t"), seen


BODY = {"messages": [{"role": "user", "content": "γεια"}]}


async def test_missing_authorization_is_401():
    client, _ = make_client()
    r = await client.post("/assistant/chat", json=BODY)
    assert r.status_code == 401


async def test_expired_jwt_is_401():
    client, _ = make_client()
    r = await client.post("/assistant/chat", json=BODY, headers={"Authorization": f"Bearer {jwt(-10)}"})
    assert r.status_code == 401


async def test_garbage_token_is_401():
    client, _ = make_client()
    r = await client.post("/assistant/chat", json=BODY, headers={"Authorization": "Bearer nope"})
    assert r.status_code == 401


async def test_chat_streams_sse_events_and_passes_token_to_mcp():
    llm = OneShotLlm()
    client, seen = make_client(llm)
    token = jwt()
    r = await client.post("/assistant/chat", json=BODY, headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/event-stream")
    assert 'event: text\ndata: {"delta": "Γεια"}\n\n' in r.text
    assert r.text.rstrip().endswith('"steps": 1}')
    assert "event: done" in r.text
    assert seen["token"] == token
    assert "client" in llm.system.lower()  # ROLE_CLIENT claim reached the prompt
    assert token not in r.text


async def test_mcp_rejection_becomes_unauthorized_error_event():
    @asynccontextmanager
    async def rejecting(url, token):
        raise McpAuthError("token rejected")
        yield  # pragma: no cover

    client, _ = make_client(opener=rejecting)
    r = await client.post("/assistant/chat", json=BODY, headers={"Authorization": f"Bearer {jwt()}"})
    assert r.status_code == 200
    assert 'event: error\ndata: {"code": "unauthorized"' in r.text


@pytest.mark.parametrize("payload", [{"messages": []}, {"messages": [{"role": "assistant", "content": "x"}]}])
async def test_invalid_conversation_is_rejected(payload):
    client, _ = make_client()
    r = await client.post("/assistant/chat", json=payload, headers={"Authorization": f"Bearer {jwt()}"})
    assert r.status_code == 422
