"""A card proposed by the CLI brain is executed by POST /assistant/confirm, like one from the API brain."""

from __future__ import annotations

import json
from contextlib import asynccontextmanager
from datetime import timedelta

import httpx
import pytest

from app.main import create_app
from app.mcp_client import ToolOutcome
from app.settings import Settings
from tests.fake_memory import FakeMemory
from tests.test_chat_route import jwt
from tests.test_cli_agent import DENIED, DONE, result, text, use
from tests.test_confirm_route import Session, WallClock

ARGS = {"title": "Logo", "description": "Νέο λογότυπο", "budget": 150, "deadline": "2027-01-31"}


def build(clock: WallClock):
    settings = Settings(brain="claude-cli", mcp_url="http://mcp")
    tokens = {name: jwt(sub=name) for name in ("alice", "bob")}
    sessions = {tokens["alice"]: Session("alice", "CLIENT"), tokens["bob"]: Session("bob", "CLIENT")}

    @asynccontextmanager
    async def opener(url, token):
        yield sessions[token]

    async def lines(argv, prompt, env, cwd):
        for obj in [use("w1", "post_project", ARGS), result("w1", DENIED, is_error=True), text("Περιμένω."), DONE]:
            yield obj

    app = create_app(settings, open_mcp=opener, memory=FakeMemory(clock), cli_lines=lines)
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t")
    headers = {n: {"Authorization": f"Bearer {t}"} for n, t in tokens.items()}
    return client, headers, sessions[tokens["alice"]], sessions[tokens["bob"]]


async def card_id(client, headers) -> str:
    r = await client.post("/assistant/chat", json={"message": "ανάρτησε"}, headers=headers)
    block = next(b for b in r.text.split("\n\n") if b.startswith("event: confirm"))
    return json.loads(block.split("data: ", 1)[1])["id"]


async def test_cli_card_runs_once_and_only_for_its_owner():
    client, headers, alice, bob = build(WallClock())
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
    clock = WallClock()
    client, headers, alice, _ = build(clock)
    action = await card_id(client, headers["alice"])
    clock.now += timedelta(minutes=15, seconds=1)
    late = await client.post("/assistant/confirm", json={"id": action}, headers=headers["alice"])
    assert late.status_code == 410 and alice.called == []


@pytest.mark.parametrize(
    ("found", "first"),
    [
        (ToolOutcome(True, "", {"id": 7, "title": "Νέο λογότυπο"}), {"label": "Τίτλος", "value": "Νέο λογότυπο"}),
        (ToolOutcome(False, "Project 7 not found."), {"label": "Κωδικός project", "value": "7"}),
    ],
)
@pytest.mark.parametrize(
    ("tool", "role", "args"),
    [
        ("complete_project", "ADMIN", {"project_id": 7}),
        ("review_project", "ADMIN", {"project_id": 7, "rating": 5, "comment": "Άψογο"}),
        ("apply_to_project", "FREELANCER", {"project_id": 7, "message": "Θα το κάνω", "proposed_budget": 100}),
        ("send_project_message", "CLIENT", {"project_id": 7, "content": "Καλημέρα"}),
    ],
)
async def test_every_project_card_names_the_project(found, first, tool, role, args):
    session = Session("root", role, result=found)
    token = jwt(sub="root")

    @asynccontextmanager
    async def opener(url, token):
        yield session

    async def lines(argv, prompt, env, cwd):
        for obj in [use("w1", tool, args), result("w1", DENIED, is_error=True), DONE]:
            yield obj

    settings = Settings(brain="claude-cli", mcp_url="http://mcp")
    app = create_app(settings, open_mcp=opener, memory=FakeMemory(WallClock()), cli_lines=lines)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as client:
        headers = {"Authorization": f"Bearer {token}"}
        r = await client.post("/assistant/chat", json={"message": "κλείσε το 7"}, headers=headers)
    block = next(b for b in r.text.split("\n\n") if b.startswith("event: confirm"))
    params = json.loads(block.split("data: ", 1)[1])["params"]
    assert params[0] == first
    assert session.called == [("get_project", {"project_id": 7})]  # the lookup only: the write never ran
