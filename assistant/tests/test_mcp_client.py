import gc
import logging

import pytest

from app.mcp_client import McpAuthError, mcp_session
from tests.fake_mcp import run_fake_mcp

TOKEN = "good-token"


async def test_token_sent_as_bearer():
    with run_fake_mcp(TOKEN) as fake:
        async with mcp_session(fake.url, TOKEN) as s:
            tools = await s.list_tools()
        names = {t.name for t in tools}
        assert {"whoami", "echo", "boom"} <= names
        assert all(a == f"Bearer {TOKEN}" for a in fake.seen_auth)
        assert fake.seen_auth


async def test_list_tools_returns_specs_with_schema():
    with run_fake_mcp(TOKEN) as fake:
        async with mcp_session(fake.url, TOKEN) as s:
            tools = {t.name: t for t in await s.list_tools()}
        assert tools["echo"].input_schema["properties"]["text"]["type"] == "string"
        assert tools["echo"].description


async def test_call_tool_ok_and_structured():
    with run_fake_mcp(TOKEN) as fake:
        async with mcp_session(fake.url, TOKEN) as s:
            out = await s.call_tool("whoami", {})
            echoed = await s.call_tool("echo", {"text": "γεια"})
    assert out.ok and out.structured["role"] == "CLIENT"
    assert echoed.ok and "γεια" in echoed.text


async def test_tool_failure_maps_to_error_outcome():
    with run_fake_mcp(TOKEN) as fake:
        async with mcp_session(fake.url, TOKEN) as s:
            out = await s.call_tool("boom", {})
    assert out.ok is False and out.text


async def test_unauthorized_raises_auth_error():
    with run_fake_mcp(TOKEN) as fake:
        with pytest.raises(McpAuthError):
            async with mcp_session(fake.url, "wrong-token") as s:
                await s.list_tools()


async def test_token_not_in_logs(caplog):
    caplog.set_level(logging.DEBUG)
    with run_fake_mcp(TOKEN) as fake:
        async with mcp_session(fake.url, TOKEN) as s:
            await s.list_tools()
            await s.call_tool("echo", {"text": "x"})
        with pytest.raises(McpAuthError):
            async with mcp_session(fake.url, "secret-bad-token") as s:
                await s.list_tools()
    text = caplog.text
    assert TOKEN not in text and "secret-bad-token" not in text


async def test_token_not_kept_after_session():
    with run_fake_mcp(TOKEN) as fake:
        async with mcp_session(fake.url, TOKEN) as s:
            await s.list_tools()
    assert not _mentions(vars(s), TOKEN)
    import app.mcp_client as mod

    assert not _mentions(vars(mod), TOKEN)
    gc.collect()


def _mentions(obj, needle: str, depth: int = 0) -> bool:
    if depth > 4:
        return False
    if isinstance(obj, str):
        return needle in obj
    if isinstance(obj, dict):
        return any(_mentions(k, needle, depth + 1) or _mentions(v, needle, depth + 1) for k, v in obj.items())
    if isinstance(obj, (list, tuple, set)):
        return any(_mentions(v, needle, depth + 1) for v in obj)
    return False


async def test_list_tools_follows_the_cursor_to_later_pages():
    from types import SimpleNamespace

    from app.mcp_client import McpSession, _AuthWatch

    def page(name: str, cursor: str | None) -> SimpleNamespace:
        tool = SimpleNamespace(name=name, description="", input_schema={"type": "object"})
        return SimpleNamespace(tools=[tool], next_cursor=cursor)

    class TwoPages:
        def __init__(self) -> None:
            self.cursors: list[str | None] = []

        async def list_tools(self, *, params=None):
            self.cursors.append(params.cursor if params else None)
            return page("first", "page-2") if params is None else page("second", None)

    session = TwoPages()
    tools = await McpSession(session, _AuthWatch()).list_tools()  # type: ignore[arg-type]

    assert [t.name for t in tools] == ["first", "second"]
    assert session.cursors == [None, "page-2"]
