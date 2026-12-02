from __future__ import annotations

import asyncio
import json
import logging

import httpx
import pytest

from app.memory import (
    ActionRecord,
    BackendMemory,
    MemoryConflict,
    MemoryForbidden,
    MemoryGone,
    MemoryNotFound,
    MemoryUnavailable,
)
from app.settings import Settings
from tests.fake_memory import FakeMemory

ACTION = {
    "id": "a1",
    "conversationId": "c1",
    "messageSeq": 2,
    "tool": "post_project",
    "title": "Νέα αγγελία",
    "params": {"title": "Site"},
    "display": [{"label": "Τίτλος", "value": "Site"}],
    "status": "PENDING",
    "createdAt": "2026-11-26T10:00:00Z",
    "expiresAt": "2026-11-26T10:15:00Z",
    "decidedAt": None,
    "resultSummary": None,
    "resultEntities": [],
}


def backend(handler, key="secret-key") -> BackendMemory:
    return BackendMemory("http://backend.test/", key, transport=httpx.MockTransport(handler))


async def test_sends_key_and_bearer_but_never_logs_them(caplog):
    seen: list[httpx.Request] = []

    def handler(request):
        seen.append(request)
        return httpx.Response(200, json={"id": "c1"})

    with caplog.at_level(logging.DEBUG):
        assert await backend(handler).create_conversation("user-token", "Γεια") == "c1"
    assert seen[0].headers["authorization"] == "Bearer user-token"
    assert seen[0].headers["x-assistant-key"] == "secret-key"
    assert str(seen[0].url) == "http://backend.test/api/assistant/conversations"
    assert json.loads(seen[0].content) == {"title": "Γεια"}
    assert "user-token" not in caplog.text and "secret-key" not in caplog.text


@pytest.mark.parametrize(
    "status,error",
    [
        (404, MemoryNotFound),
        (403, MemoryForbidden),
        (410, MemoryGone),
        (409, MemoryConflict),
        (500, MemoryUnavailable),
        (503, MemoryUnavailable),
        (400, MemoryUnavailable),
        (401, MemoryUnavailable),
    ],
)
async def test_maps_status_codes(status, error):
    with pytest.raises(error):
        await backend(lambda r: httpx.Response(status, json={})).claim_action("t", "a1", True)


async def test_unreachable_backend_is_unavailable():
    def handler(request):
        raise httpx.ConnectError("refused", request=request)

    with pytest.raises(MemoryUnavailable):
        await backend(handler).get_conversation("t", "c1")


async def test_non_json_answer_is_unavailable():
    with pytest.raises(MemoryUnavailable):
        await backend(lambda r: httpx.Response(200, text="<html>")).get_conversation("t", "c1")


async def test_claim_parses_action():
    seen = []

    def handler(request):
        seen.append((request.method, request.url.path, json.loads(request.content)))
        return httpx.Response(200, json={**ACTION, "status": "EXECUTING"})

    action = await backend(handler).claim_action("t", "a1", True)
    assert seen == [("POST", "/api/assistant/actions/a1/claim", {"approve": True})]
    assert action == ActionRecord(
        "a1",
        "c1",
        "post_project",
        "Νέα αγγελία",
        {"title": "Site"},
        [{"label": "Τίτλος", "value": "Site"}],
        "EXECUTING",
        "2026-11-26T10:15:00Z",
        None,
        [],
    )


async def test_conversation_and_writes_use_the_backend_contract():
    seen = []

    def handler(request):
        body = json.loads(request.content) if request.content else None
        seen.append((request.method, request.url.path, body))
        if request.method == "GET":
            return httpx.Response(
                200,
                json={
                    "id": "c1",
                    "title": "Γεια",
                    "updatedAt": "2026-11-26T10:00:00Z",
                    "messages": [{"seq": 1, "kind": "USER", "content": "γεια", "tools": [], "actionId": None}],
                    "actions": [ACTION],
                },
            )
        if request.method == "PUT":
            return httpx.Response(204)
        if request.url.path.endswith("/messages"):
            return httpx.Response(200, json={"seq": 2})
        return httpx.Response(200, json=ACTION)

    memory = backend(handler)
    conv = await memory.get_conversation("t", "c1")
    assert conv.messages[0].kind == "USER" and conv.messages[0].content == "γεια"
    assert conv.actions[0].tool == "post_project"
    assert await memory.add_message("t", "c1", "ACTION_RESULT", "ok", action_id="a1") == 2
    await memory.update_message("t", "c1", 2, "text", [{"id": "t1"}])
    await memory.create_action("t", "c1", 2, "post_project", "Τ", {"title": "Site"}, [], "tu1")
    await memory.finish_action("t", "a1", "CONFIRMED", "done", [{"id": 1}])
    assert seen[1:] == [
        (
            "POST",
            "/api/assistant/conversations/c1/messages",
            {"kind": "ACTION_RESULT", "content": "ok", "tools": [], "actionId": "a1"},
        ),
        ("PUT", "/api/assistant/conversations/c1/messages/2", {"content": "text", "tools": [{"id": "t1"}]}),
        (
            "POST",
            "/api/assistant/actions",
            {
                "conversationId": "c1",
                "messageSeq": 2,
                "tool": "post_project",
                "title": "Τ",
                "params": {"title": "Site"},
                "display": [],
                "toolUseId": "tu1",
            },
        ),
        (
            "POST",
            "/api/assistant/actions/a1/result",
            {"status": "CONFIRMED", "summary": "done", "entities": [{"id": 1}]},
        ),
    ]


async def test_ids_cannot_escape_their_path_segment():
    seen = []

    def handler(request):
        seen.append(request.url.raw_path)
        return httpx.Response(404)

    with pytest.raises(MemoryNotFound):
        await backend(handler).claim_action("t", "../conversations", True)
    assert seen == [b"/api/assistant/actions/%2E%2E%2Fconversations/claim"]


async def test_fake_claim_is_atomic():
    memory = FakeMemory()
    cid = await memory.create_conversation("alice", "t")
    action = await memory.create_action("alice", cid, 1, "post_project", "T", {}, [], "tu")
    results = await asyncio.gather(
        memory.claim_action("alice", action.id, True),
        memory.claim_action("alice", action.id, True),
        return_exceptions=True,
    )
    assert sorted(type(r).__name__ for r in results) == ["ActionRecord", "MemoryGone"]


def test_settings_read_the_backend_url_and_require_the_key(monkeypatch):
    settings = Settings(anthropic_api_key="sk", mcp_url="http://mcp", _env_file=None)  # type: ignore[arg-type]
    assert settings.backend_url == "http://backend.test"
    assert settings.assistant_internal_key.get_secret_value() == "test-internal-key"
    monkeypatch.delenv("ASSISTANT_INTERNAL_KEY")
    with pytest.raises(ValueError):
        Settings(anthropic_api_key="sk", mcp_url="http://mcp", _env_file=None)  # type: ignore[arg-type]
