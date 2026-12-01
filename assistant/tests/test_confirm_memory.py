"""Confirm on the backend's action log: one execution per card, and every outcome lands in the conversation."""
from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager
from datetime import timedelta

import pytest

from app.history import to_model_messages
from app.mcp_client import McpAuthError, McpError
from app.memory import MemoryUnavailable
from tests.fake_memory import FakeMemory
from tests.test_chat_route import jwt
from tests.test_confirm_route import Session, WallClock, WriteLlm, auth, build, confirm, propose

NO_ANSWER = "Η υπηρεσία δεν απάντησε."
CUT_OFF = "Άγνωστο αποτέλεσμα: η σύνδεση με την υπηρεσία διακόπηκε. Έλεγξε αν έγινε η αλλαγή πριν τη ζητήσεις ξανά."
ROLE_REFUSED = "Η ενέργεια δεν επιτρέπεται για τον ρόλο σου."


async def conversation(memory, action):
    return await memory.get_conversation(jwt(sub="alice"), action.conversation_id)


async def results(memory, action):
    return [
        (m.action_id, m.content)
        for m in (await conversation(memory, action)).messages
        if m.kind == "ACTION_RESULT"
    ]


class Failing(Session):
    def __init__(self, error: BaseException, **kw):
        super().__init__(**kw)
        self.error = error

    async def call_tool(self, name, args):
        if name != "whoami":
            self.called.append((name, args))
            raise self.error
        return await super().call_tool(name, args)


def converting(session):
    """What mcp_session does with anything raised inside it, cancellation of its transport included."""

    @asynccontextmanager
    async def opener(url, token):
        try:
            yield session
        except McpAuthError:
            raise
        except BaseException as exc:
            raise McpError("mcp unavailable") from exc

    return opener


async def test_card_survives_restart_and_executes():
    memory = FakeMemory()
    first, _ = build(llm=WriteLlm(), memory=memory)
    r = await first.post("/assistant/chat", json={"message": "δέξου"}, headers=auth())
    block = next(b for b in r.text.split("\n\n") if b.startswith("event: confirm"))
    aid = json.loads(block.split("data: ", 1)[1])["id"]

    restarted, session = build(memory=memory)
    done = await confirm(restarted, aid)
    assert done.status_code == 200 and done.json()["status"] == "ok"
    assert session.called == [("decide_application", {"application_id": 7})]
    action = memory.actions[aid].record
    assert await results(memory, action) == [(aid, 'ok: {"id": 1}')]
    last = to_model_messages(await conversation(memory, action))[-1]
    assert last["role"] == "user"
    assert last["content"].endswith('<action_result>decide_application CONFIRMED: {"id": 1}</action_result>')


async def test_parallel_confirm_executes_once():
    memory = FakeMemory()
    action = await propose(memory)
    client, session = build(memory=memory)
    replies = await asyncio.gather(confirm(client, action.id), confirm(client, action.id))
    assert sorted(r.status_code for r in replies) == [200, 410]
    assert len(session.called) == 1
    assert len(await results(memory, action)) == 1


async def test_other_user_confirm_403_no_call():
    memory = FakeMemory()
    action = await propose(memory)
    client, session = build(session=Session(user="mallory"), memory=memory)
    r = await confirm(client, action.id, headers=auth(sub="mallory"))
    assert r.status_code == 403
    assert session.called == []
    assert memory.actions[action.id].record.status == "PENDING"
    assert await results(memory, action) == []


async def test_expired_card_410_and_expired_in_history():
    clock = WallClock()
    memory = FakeMemory(clock)
    action = await propose(memory)
    clock.now += timedelta(minutes=15, seconds=1)
    client, session = build(memory=memory)
    assert (await confirm(client, action.id)).status_code == 410
    assert session.called == []
    assert [a.status for a in (await conversation(memory, action)).actions] == ["EXPIRED"]


async def test_cancel_is_written_to_conversation():
    memory = FakeMemory()
    action = await propose(memory)
    client, session = build(memory=memory)
    r = await confirm(client, action.id, approve=False)
    assert r.json() == {"status": "cancelled", "tool": "decide_application", "summary": "", "entities": []}
    assert session.called == []
    assert await results(memory, action) == [(action.id, "cancelled")]


@pytest.mark.parametrize("error", [RuntimeError("boom"), asyncio.CancelledError()], ids=["raises", "cancelled"])
async def test_mcp_failure_marks_unknown(error):
    memory = FakeMemory()
    action = await propose(memory)
    session = Failing(error)
    client, _ = build(session=session, memory=memory, opener=converting(session))
    r = await confirm(client, action.id)
    assert r.status_code == 502 and r.json()["detail"] == "mcp_unavailable"
    record = memory.actions[action.id].record
    assert (record.status, record.result_summary) == ("UNKNOWN", CUT_OFF)
    assert await results(memory, action) == [(action.id, f"unknown: {CUT_OFF}")]


async def test_token_rejected_during_the_call_is_401_and_marks_failed():
    memory = FakeMemory()
    action = await propose(memory)
    session = Failing(McpAuthError("token rejected"))
    client, _ = build(session=session, memory=memory, opener=converting(session))
    assert (await confirm(client, action.id)).status_code == 401
    record = memory.actions[action.id].record
    assert (record.status, record.result_summary) == ("FAILED", NO_ANSWER)


async def test_role_refusal_marks_failed():
    memory = FakeMemory()
    action = await propose(memory, "set_user_approval", {"username": "bob"})
    client, session = build(session=Session(role="CLIENT"), memory=memory)
    assert (await confirm(client, action.id)).status_code == 403
    assert session.called == []
    record = memory.actions[action.id].record
    assert (record.status, record.result_summary) == ("FAILED", ROLE_REFUSED)
    assert await results(memory, action) == [(action.id, f"error: {ROLE_REFUSED}")]


@pytest.mark.parametrize("approve", [True, False])
async def test_conversation_that_cannot_be_written_does_not_fail_the_decision(approve):
    class ReadOnly(FakeMemory):
        async def add_message(self, token, cid, kind, content, tools=(), action_id=None):
            if kind == "ACTION_RESULT":
                raise MemoryUnavailable("down")
            return await super().add_message(token, cid, kind, content, tools, action_id)

    memory = ReadOnly()
    action = await propose(memory)
    client, session = build(memory=memory)
    r = await confirm(client, action.id, approve=approve)
    assert r.status_code == 200 and r.json()["status"] == ("ok" if approve else "cancelled")
    assert len(session.called) == int(approve)


async def test_card_of_a_deleted_conversation_still_executes():
    memory = FakeMemory()
    action = await propose(memory)
    memory.actions[action.id].record.conversation_id = None
    client, session = build(memory=memory)
    r = await confirm(client, action.id)
    assert r.status_code == 200 and len(session.called) == 1
    assert memory.actions[action.id].record.status == "CONFIRMED"
    assert all(m.kind != "ACTION_RESULT" for c in memory.conversations.values() for m in c.messages)
