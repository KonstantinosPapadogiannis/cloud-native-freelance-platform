from __future__ import annotations

import json
from contextlib import asynccontextmanager

import httpx

from app.llm import ToolCall, TurnEnd
from app.limits import RateLimiter
from app.main import create_app
from app.mcp_client import McpAuthError, ToolOutcome, ToolSpec
from app.pending import PendingStore
from app.settings import Settings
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


def build(session=None, llm=None, pending=None, limiter=None, opener=None):
    settings = Settings(anthropic_api_key="sk-test", mcp_url="http://mcp")  # type: ignore[arg-type]
    session = session or Session()

    @asynccontextmanager
    async def default_opener(url, token):
        yield session

    app = create_app(
        settings, llm=llm or OneShotLlm(), open_mcp=opener or default_opener, pending=pending, limiter=limiter
    )
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t"), session


def auth(sub="alice", **kw):
    return {"Authorization": f"Bearer {jwt(sub=sub, **kw)}"}


async def confirm(client, action_id, headers=None, **body):
    return await client.post("/assistant/confirm", json={"id": action_id, **body}, headers=headers or auth())


async def test_confirm_executes_the_pending_action_once_as_the_user():
    pending = PendingStore(300, Clock())
    action = pending.create("alice", "decide_application", {"application_id": 7, "accept": True})
    client, session = build(pending=pending)
    r = await confirm(client, action.id)
    assert r.status_code == 200
    assert r.json()["status"] == "ok" and r.json()["tool"] == "decide_application"
    assert session.called == [("decide_application", {"application_id": 7, "accept": True})]
    again = await confirm(client, action.id)
    assert again.status_code == 410
    assert len(session.called) == 1  # double confirm never re-executes


async def test_confirm_requires_a_token():
    client, _ = build()
    r = await client.post("/assistant/confirm", json={"id": "x"})
    assert r.status_code == 401


async def test_confirm_by_other_user_is_403_and_does_not_execute():
    pending = PendingStore(300, Clock())
    action = pending.create("alice", "decide_application", {})
    client, session = build(session=Session(user="mallory"), pending=pending)
    r = await confirm(client, action.id, headers=auth(sub="alice"))  # forged sub claims to be alice
    assert r.status_code == 403
    assert session.called == []


async def test_ownership_uses_whoami_not_the_jwt_sub():
    pending = PendingStore(300, Clock())
    action = pending.create("alice", "decide_application", {})
    client, session = build(session=Session(user="alice"), pending=pending)
    r = await confirm(client, action.id, headers=auth(sub="mallory"))
    assert r.status_code == 200 and len(session.called) == 1


async def test_expired_confirmation_is_410():
    clock = Clock()
    pending = PendingStore(300, clock)
    action = pending.create("alice", "decide_application", {})
    clock.now += 301
    client, session = build(pending=pending)
    r = await confirm(client, action.id)
    assert r.status_code == 410 and session.called == []


async def test_unknown_confirmation_is_404():
    client, _ = build()
    assert (await confirm(client, "nope")).status_code == 404


async def test_confirm_refuses_tool_not_allowed_for_role():
    pending = PendingStore(300, Clock())
    action = pending.create("alice", "set_user_approval", {"username": "bob"})
    client, session = build(session=Session(role="CLIENT"), pending=pending)
    r = await confirm(client, action.id)
    assert r.status_code == 403 and r.json()["detail"] == "tool_not_allowed"
    assert session.called == []


async def test_confirm_with_forged_token_is_401():
    pending = PendingStore(300, Clock())
    action = pending.create("alice", "decide_application", {})
    client, session = build(session=Session(whoami_ok=False), pending=pending)
    assert (await confirm(client, action.id)).status_code == 401
    assert session.called == []


async def test_confirm_mcp_rejection_is_401():
    @asynccontextmanager
    async def rejecting(url, token):
        raise McpAuthError("x")
        yield  # pragma: no cover

    client, _ = build(opener=rejecting)
    assert (await confirm(client, "x")).status_code == 401


async def test_cancel_discards_the_action():
    pending = PendingStore(300, Clock())
    action = pending.create("alice", "decide_application", {})
    client, session = build(pending=pending)
    r = await confirm(client, action.id, approve=False)
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert (await confirm(client, action.id)).status_code == 410
    assert session.called == []


async def test_tool_failure_is_reported_not_raised():
    pending = PendingStore(300, Clock())
    action = pending.create("alice", "decide_application", {})
    client, _ = build(session=Session(result=ToolOutcome(False, "Το εργαλείο απέτυχε.")), pending=pending)
    r = await confirm(client, action.id)
    assert r.status_code == 200 and r.json()["status"] == "error" and r.json()["entities"] == []


async def test_confirm_returns_entities_of_the_result():
    pending = PendingStore(300, Clock())
    action = pending.create("alice", "post_project", {"title": "Site"})
    done = ToolOutcome(True, "{}", {"id": 5, "title": "Site", "status": "PENDING"})
    client, _ = build(session=Session(result=done), pending=pending)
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
    pending = PendingStore(300, Clock())
    client, session = build(llm=WriteLlm(), pending=pending)
    r = await client.post(
        "/assistant/chat", json={"messages": [{"role": "user", "content": "δέξου"}]}, headers=auth()
    )
    block = next(b for b in r.text.split("\n\n") if b.startswith("event: confirm"))
    data = json.loads(block.split("data: ", 1)[1])
    assert session.called == []
    ok = await confirm(client, data["id"])
    assert ok.status_code == 200 and session.called == [("decide_application", {"application_id": 7})]


async def test_rate_limit_is_keyed_by_whoami_username_not_jwt_sub():
    limiter = RateLimiter(1, 100, Clock())
    client, _ = build(limiter=limiter)
    body = {"messages": [{"role": "user", "content": "γεια"}]}
    first = await client.post("/assistant/chat", json=body, headers=auth(sub="a1"))
    assert "event: done" in first.text
    second = await client.post("/assistant/chat", json=body, headers=auth(sub="a2"))  # other sub, same account
    assert 'event: error\ndata: {"code": "rate_limited"' in second.text
    assert "event: done" not in second.text


async def test_daily_limit_event_and_no_llm_call():
    llm = OneShotLlm()
    client, _ = build(llm=llm, limiter=RateLimiter(100, 0, Clock()))
    r = await client.post("/assistant/chat", json={"messages": [{"role": "user", "content": "x"}]}, headers=auth())
    assert '"code": "daily_limit"' in r.text
    assert llm.system == ""


async def test_other_users_have_their_own_rate_budget():
    limiter = RateLimiter(1, 100, Clock())
    body = {"messages": [{"role": "user", "content": "γεια"}]}
    c1, _ = build(session=Session(user="alice"), limiter=limiter)
    c2, _ = build(session=Session(user="bob"), limiter=limiter)
    assert "event: done" in (await c1.post("/assistant/chat", json=body, headers=auth())).text
    assert "event: done" in (await c2.post("/assistant/chat", json=body, headers=auth())).text
