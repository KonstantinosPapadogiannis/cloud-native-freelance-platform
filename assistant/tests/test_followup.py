"""The second round after a confirmed card: the assistant reports what happened, and can change nothing."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

import httpx

from app.agent import NOT_ALLOWED
from app.llm import TextDelta, ToolCall, TurnEnd
from app.main import create_app
from app.mcp_client import ToolOutcome
from app.prompts import FOLLOWUP_NOTE
from app.settings import Settings
from tests.fake_memory import FakeMemory
from tests.test_chat_memory import events
from tests.test_cli_agent import DENIED, DONE, result, text, use
from tests.test_confirm_route import Session, WriteLlm, auth, build, confirm


class FollowupLlm:
    """Records what the model is given in the second round; optionally tries a write first."""

    def __init__(self, write: bool = False) -> None:
        self.write = write
        self.messages: list[list[dict]] = []
        self.tools: list[list[str]] = []

    async def stream_turn(self, *, system, messages, tools, max_tokens):
        self.messages.append(messages)
        self.tools.append([t["name"] for t in tools])
        if self.write and len(self.messages) == 1:
            yield TurnEnd([], [ToolCall("f1", "decide_application", {"application_id": 9})], "tool_use", 1, 1)
            return
        yield TextDelta("Έγινε")
        yield TurnEnd([{"type": "text", "text": "Έγινε"}], [], "end_turn", 1, 1)


async def settled(memory: FakeMemory, ok: bool = True, approve: bool = True) -> tuple[str, str]:
    """A conversation whose card was decided: returns (conversation id, action id)."""
    client, _ = build(
        session=Session(result=ToolOutcome(ok, '{"id": 1}' if ok else "boom")), llm=WriteLlm(), memory=memory
    )
    r = await client.post("/assistant/chat", json={"message": "δέξου"}, headers=auth())
    got = events(r)
    cid = next(d["id"] for n, d in got if n == "conversation")
    aid = next(d["id"] for n, d in got if n == "confirm")
    await confirm(client, aid, approve=approve)
    return cid, aid


async def follow(memory: FakeMemory, cid: str, aid: str, llm=None, headers=None):
    client, session = build(llm=llm or FollowupLlm(), memory=memory)
    r = await client.post(
        "/assistant/chat", json={"conversation_id": cid, "after_action": aid}, headers=headers or auth()
    )
    return r, session


async def test_followup_sees_result():
    memory, llm = FakeMemory(), FollowupLlm()
    cid, aid = await settled(memory)
    r, _ = await follow(memory, cid, aid, llm)
    assert r.status_code == 200 and [n for n, _ in events(r)] == ["text", "done"]
    last = llm.messages[0][-1]
    assert last["role"] == "user"
    assert '<action_result>decide_application CONFIRMED: {"id": 1}</action_result>' in last["content"]
    assert FOLLOWUP_NOTE in last["content"]
    kinds = [(m.kind, m.content) for m in memory.conversations[cid].messages]
    assert [k for k, _ in kinds] == ["USER", "ASSISTANT", "ACTION_RESULT", "ASSISTANT"]  # no new USER message
    assert kinds[-1][1] == "Έγινε"


async def test_followup_after_a_failed_action_is_allowed():
    memory = FakeMemory()
    cid, aid = await settled(memory, ok=False)
    r, _ = await follow(memory, cid, aid)
    assert r.status_code == 200 and [n for n, _ in events(r)] == ["text", "done"]


async def test_followup_offers_no_write_tools():
    memory, llm = FakeMemory(), FollowupLlm()
    cid, aid = await settled(memory)
    await follow(memory, cid, aid, llm)
    assert "my_projects" in llm.tools[0] and "decide_application" not in llm.tools[0]


async def test_followup_write_attempt_makes_no_card_and_no_call(caplog):
    memory, llm = FakeMemory(), FollowupLlm(write=True)
    cid, aid = await settled(memory)
    with caplog.at_level(logging.INFO, logger="ergohub.assistant.audit"):
        r, session = await follow(memory, cid, aid, llm)
    assert [n for n, _ in events(r)] == ["text", "done"]  # no confirm, no tool chip
    assert session.called == [] and list(memory.actions) == [aid]
    refused = llm.messages[1][-1]["content"][0]
    assert refused["is_error"] and refused["content"] == NOT_ALLOWED
    assert "status=refused_followup" in caplog.text


async def test_cli_followup_write_attempt_makes_no_card_no_chip_and_no_call(caplog):
    memory = FakeMemory()
    cid, aid = await settled(memory)
    prompts: list[str] = []

    async def lines(argv, prompt, env, cwd):
        prompts.append(prompt)
        for obj in [
            use("w2", "decide_application", {"application_id": 9}),
            result("w2", DENIED, is_error=True),
            text("Έγινε."),
            DONE,
        ]:
            yield obj

    session = Session()

    @asynccontextmanager
    async def opener(url, token):
        yield session

    app = create_app(Settings(brain="claude-cli", mcp_url="http://mcp"), open_mcp=opener, memory=memory, cli_lines=lines)
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")
    with caplog.at_level(logging.INFO, logger="ergohub.assistant.audit"):
        r = await client.post(
            "/assistant/chat", json={"conversation_id": cid, "after_action": aid}, headers=auth()
        )
    assert [n for n, _ in events(r)] == ["text", "done"]
    assert session.called == [] and list(memory.actions) == [aid]
    assert "Αποτέλεσμα ενέργειας: decide_application CONFIRMED" in prompts[0] and FOLLOWUP_NOTE in prompts[0]
    assert "status=refused_followup" in caplog.text


async def test_followup_twice_is_409():
    memory = FakeMemory()
    cid, aid = await settled(memory)
    first, _ = await follow(memory, cid, aid)
    second, _ = await follow(memory, cid, aid)
    assert first.status_code == 200
    assert second.status_code == 409 and second.json()["detail"] == "followup_not_available"


async def test_followup_for_cancelled_is_409():
    memory = FakeMemory()
    cid, aid = await settled(memory, approve=False)
    r, _ = await follow(memory, cid, aid)
    assert r.status_code == 409 and r.json()["detail"] == "followup_not_available"


async def test_followup_after_a_newer_message_is_409():
    memory = FakeMemory()
    cid, aid = await settled(memory)
    client, _ = build(memory=memory)
    await client.post("/assistant/chat", json={"conversation_id": cid, "message": "και τώρα;"}, headers=auth())
    r, _ = await follow(memory, cid, aid)
    assert r.status_code == 409


async def test_followup_in_another_users_conversation_is_409():
    memory = FakeMemory()
    cid, aid = await settled(memory)
    r, _ = await follow(memory, cid, aid, headers=auth(sub="mallory"))
    assert r.status_code == 409 and len(memory.conversations[cid].messages) == 3


async def test_followup_with_a_foreign_action_id_is_409():
    memory = FakeMemory()
    cid, _ = await settled(memory)
    r, _ = await follow(memory, cid, "no-such-action")
    assert r.status_code == 409
