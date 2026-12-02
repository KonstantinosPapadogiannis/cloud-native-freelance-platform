from __future__ import annotations

import json
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta

import httpx

from app.limits import RateLimiter
from app.llm import ToolCall, TurnEnd
from app.main import create_app
from app.mcp_client import McpAuthError, McpError, ToolOutcome, ToolSpec
from app.memory import MemoryUnavailable
from app.settings import Settings
from tests.fake_memory import FakeMemory
from tests.test_chat_route import OneShotLlm, jwt


class Session:
    """MCP stub: whoami answers with the *backend's* view of the caller."""

    def __init__(self, user="alice", role="CLIENT", whoami_ok=True, result=None):
        self.user, self.role, self.whoami_ok = user, role, whoami_ok
        self.result = result or ToolOutcome(True, '{"id": 1}')
        self.called: list[tuple[str, dict]] = []

    async def list_tools(self):
        return [ToolSpec(n, "", {"type": "object"}) for n in ("whoami", "my_projects", "decide_application")]

    async def call_tool(self, name, args):
        if name == "whoami":
            ok = self.whoami_ok
            return ToolOutcome(ok, "", {"username": self.user, "role": self.role} if ok else None)
        self.called.append((name, args))
        return self.result


class Clock:
    now = 1000.0

    def __call__(self):
        return self.now


class WallClock:
    now = datetime(2026, 11, 26, 12, 0, tzinfo=UTC)

    def __call__(self):
        return self.now


async def propose(memory, tool="decide_application", params=None, owner="alice"):
    """A pending card in the owner's conversation, as a chat answer would leave it."""
    token = jwt(sub=owner)
    cid = await memory.create_conversation(token, "t")
    seq = await memory.add_message(token, cid, "ASSISTANT", "")
    return await memory.create_action(token, cid, seq, tool, tool, params or {}, [], "w")


def build(session=None, llm=None, memory=None, limiter=None, opener=None):
    settings = Settings(anthropic_api_key="sk-test", mcp_url="http://mcp")  # type: ignore[arg-type]
    session = session or Session()

    @asynccontextmanager
    async def default_opener(url, token):
        yield session

    app = create_app(
        settings,
        llm=llm or OneShotLlm(),
        open_mcp=opener or default_opener,
        memory=memory or FakeMemory(),
        limiter=limiter,
    )
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t"), session


def auth(sub="alice", **kw):
    return {"Authorization": f"Bearer {jwt(sub=sub, **kw)}"}


async def confirm(client, action_id, headers=None, **body):
    return await client.post("/assistant/confirm", json={"id": action_id, **body}, headers=headers or auth())


async def test_confirm_executes_the_pending_action_once_as_the_user():
    memory = FakeMemory()
    action = await propose(memory, params={"application_id": 7, "accept": True})
    client, session = build(memory=memory)
    r = await confirm(client, action.id)
    assert r.status_code == 200
    assert r.json()["status"] == "ok" and r.json()["tool"] == "decide_application"
    assert session.called == [("decide_application", {"application_id": 7, "accept": True})]
    assert memory.actions[action.id].record.status == "CONFIRMED"
    again = await confirm(client, action.id)
    assert again.status_code == 410
    assert len(session.called) == 1  # double confirm never re-executes


async def test_confirm_requires_a_token():
    client, _ = build()
    r = await client.post("/assistant/confirm", json={"id": "x"})
    assert r.status_code == 401


async def test_confirm_by_other_user_is_403_and_does_not_execute():
    memory = FakeMemory()
    action = await propose(memory)
    client, session = build(session=Session(user="mallory"), memory=memory)
    r = await confirm(client, action.id, headers=auth(sub="mallory"))
    assert r.status_code == 403 and r.json()["detail"] == "not_owner"
    assert session.called == []


async def test_expired_confirmation_is_410():
    clock = WallClock()
    memory = FakeMemory(clock)
    action = await propose(memory)
    clock.now += timedelta(minutes=15, seconds=1)
    client, session = build(memory=memory)
    r = await confirm(client, action.id)
    assert r.status_code == 410 and session.called == []


async def test_unknown_confirmation_is_404():
    client, _ = build()
    assert (await confirm(client, "nope")).status_code == 404


async def test_status_survives_an_mcp_client_that_wraps_exceptions():
    @asynccontextmanager
    async def converting(url, token):
        try:
            yield Session()
        except BaseException as exc:  # what mcp_session does with anything raised inside it
            raise McpError("mcp failed") from exc

    client, _ = build(opener=converting)
    r = await confirm(client, "nope")
    assert r.status_code == 404 and r.json()["detail"] == "not_found"


async def test_unreachable_memory_is_503_and_does_not_execute():
    class Down(FakeMemory):
        async def claim_action(self, token, aid, approve):
            raise MemoryUnavailable("down")

    client, session = build(memory=Down())
    r = await confirm(client, "x")
    assert r.status_code == 503 and r.json()["detail"] == "memory_unavailable"
    assert session.called == []


async def test_result_that_cannot_be_saved_is_still_reported():
    class Forgetful(FakeMemory):
        async def finish_action(self, *a):
            raise MemoryUnavailable("down")

    memory = Forgetful()
    action = await propose(memory)
    client, session = build(memory=memory)
    r = await confirm(client, action.id)
    assert r.status_code == 200 and r.json()["status"] == "ok" and len(session.called) == 1


async def test_confirm_refuses_tool_not_allowed_for_role():
    memory = FakeMemory()
    action = await propose(memory, "set_user_approval", {"username": "bob"})
    client, session = build(session=Session(role="CLIENT"), memory=memory)
    r = await confirm(client, action.id)
    assert r.status_code == 403 and r.json()["detail"] == "tool_not_allowed"
    assert session.called == []


async def test_confirm_with_forged_token_is_401():
    memory = FakeMemory()
    action = await propose(memory)
    client, session = build(session=Session(whoami_ok=False), memory=memory)
    assert (await confirm(client, action.id)).status_code == 401
    assert session.called == []
    assert memory.actions[action.id].record.status == "PENDING"


async def test_confirm_mcp_rejection_is_401():
    @asynccontextmanager
    async def rejecting(url, token):
        raise McpAuthError("x")
        yield  # pragma: no cover

    client, _ = build(opener=rejecting)
    assert (await confirm(client, "x")).status_code == 401


async def test_cancel_discards_the_action():
    memory = FakeMemory()
    action = await propose(memory)
    client, session = build(memory=memory)
    r = await confirm(client, action.id, approve=False)
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert (await confirm(client, action.id)).status_code == 410
    assert session.called == []


async def test_tool_failure_is_reported_not_raised():
    memory = FakeMemory()
    action = await propose(memory)
    client, _ = build(session=Session(result=ToolOutcome(False, "Το εργαλείο απέτυχε.")), memory=memory)
    r = await confirm(client, action.id)
    assert r.status_code == 200 and r.json()["status"] == "error" and r.json()["entities"] == []
    assert memory.actions[action.id].record.status == "FAILED"


async def test_confirm_returns_entities_of_the_result():
    memory = FakeMemory()
    action = await propose(memory, "post_project", {"title": "Site"})
    done = ToolOutcome(True, "{}", {"id": 5, "title": "Site", "status": "PENDING"})
    client, _ = build(session=Session(result=done), memory=memory)
    r = await confirm(client, action.id)
    assert r.json()["entities"] == [{"kind": "project", "id": 5, "label": "Site"}]


class WriteLlm:
    def __init__(self):
        self.turn = 0

    async def stream_turn(self, *, system, messages, tools, max_tokens):
        self.turn += 1
        if self.turn == 1:
            call = ToolCall("w", "decide_application", {"application_id": 7})
            yield TurnEnd([], [call], "tool_use", 1, 1)
        else:
            yield TurnEnd([{"type": "text", "text": "ok"}], [], "end_turn", 1, 1)


async def test_chat_write_tool_streams_confirm_then_confirm_endpoint_runs_it():
    client, session = build(llm=WriteLlm())
    r = await client.post("/assistant/chat", json={"message": "δέξου"}, headers=auth())
    block = next(b for b in r.text.split("\n\n") if b.startswith("event: confirm"))
    data = json.loads(block.split("data: ", 1)[1])
    assert session.called == []
    ok = await confirm(client, data["id"])
    assert ok.status_code == 200 and session.called == [("decide_application", {"application_id": 7})]


async def test_rate_limit_is_keyed_by_whoami_username_not_jwt_sub():
    limiter = RateLimiter(1, 100, Clock())
    client, _ = build(limiter=limiter)
    body = {"message": "γεια"}
    first = await client.post("/assistant/chat", json=body, headers=auth(sub="a1"))
    assert "event: done" in first.text
    second = await client.post("/assistant/chat", json=body, headers=auth(sub="a2"))  # other sub, same account
    assert 'event: error\ndata: {"code": "rate_limited"' in second.text
    assert "event: done" not in second.text


async def test_daily_limit_event_and_no_llm_call():
    llm = OneShotLlm()
    client, _ = build(llm=llm, limiter=RateLimiter(100, 0, Clock()))
    r = await client.post("/assistant/chat", json={"message": "x"}, headers=auth())
    assert '"code": "daily_limit"' in r.text
    assert llm.system == ""


async def test_other_users_have_their_own_rate_budget():
    limiter = RateLimiter(1, 100, Clock())
    body = {"message": "γεια"}
    c1, _ = build(session=Session(user="alice"), limiter=limiter)
    c2, _ = build(session=Session(user="bob"), limiter=limiter)
    assert "event: done" in (await c1.post("/assistant/chat", json=body, headers=auth())).text
    assert "event: done" in (await c2.post("/assistant/chat", json=body, headers=auth())).text
