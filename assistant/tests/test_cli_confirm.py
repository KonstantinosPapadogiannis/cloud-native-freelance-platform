"""A card proposed by the CLI brain is executed by POST /assistant/confirm, like one from the API brain."""
from __future__ import annotations

import json
from contextlib import asynccontextmanager

import httpx

from app.main import create_app
from app.pending import PendingStore
from app.settings import Settings
from tests.test_chat_route import jwt
from tests.test_cli_agent import DENIED, DONE, result, text, use
from tests.test_confirm_route import Clock, Session

ARGS = {"title": "Logo", "description": "Νέο λογότυπο", "budget": 150, "deadline": "2027-01-31"}


def build(clock: Clock):
    settings = Settings(brain="claude-cli", mcp_url="http://mcp", pending_ttl_seconds=300)
    pending = PendingStore(300, clock)
    tokens = {name: jwt(sub=name) for name in ("alice", "bob")}
    sessions = {tokens["alice"]: Session("alice", "CLIENT"), tokens["bob"]: Session("bob", "CLIENT")}

    @asynccontextmanager
    async def opener(url, token):
        yield sessions[token]

    async def lines(argv, prompt, env, cwd):
        for obj in [use("w1", "post_project", ARGS), result("w1", DENIED, is_error=True), text("Περιμένω."), DONE]:
            yield obj

    app = create_app(settings, open_mcp=opener, pending=pending, cli_lines=lines)
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")
    headers = {n: {"Authorization": f"Bearer {t}"} for n, t in tokens.items()}
    return client, headers, sessions[tokens["alice"]], sessions[tokens["bob"]]


async def card_id(client, headers) -> str:
    r = await client.post("/assistant/chat", json={"messages": [{"role": "user", "content": "ανάρτησε"}]}, headers=headers)
    block = next(b for b in r.text.split("\n\n") if b.startswith("event: confirm"))
    return json.loads(block.split("data: ", 1)[1])["id"]


async def test_cli_card_runs_once_and_only_for_its_owner():
    client, headers, alice, bob = build(Clock())
    action = await card_id(client, headers["alice"])
    assert alice.called == []  # proposing never executes
    stranger = await client.post("/assistant/confirm", json={"id": action}, headers=headers["bob"])
    assert stranger.status_code == 403 and bob.called == [] and alice.called == []
    ok = await client.post("/assistant/confirm", json={"id": action}, headers=headers["alice"])
    assert ok.status_code == 200 and ok.json()["status"] == "ok"
    assert alice.called == [("post_project", ARGS)]
    again = await client.post("/assistant/confirm", json={"id": action}, headers=headers["alice"])
    assert again.status_code == 410 and len(alice.called) == 1


async def test_cli_card_expires():
    clock = Clock()
    client, headers, alice, _ = build(clock)
    action = await card_id(client, headers["alice"])
    clock.now += 301
    late = await client.post("/assistant/confirm", json={"id": action}, headers=headers["alice"])
    assert late.status_code == 410 and alice.called == []
