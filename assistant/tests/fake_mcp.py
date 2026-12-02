"""In-process fake MCP server that records the Authorization header of each request."""

from __future__ import annotations

import socket
import threading
import time
from contextlib import contextmanager

import uvicorn
from mcp.server.mcpserver import Context, MCPServer
from starlette.responses import JSONResponse


class FakeMcp:
    def __init__(self) -> None:
        self.seen_auth: list[str | None] = []
        self.url = ""


@contextmanager
def run_fake_mcp(valid_token: str = "good-token"):
    fake = FakeMcp()
    mcp = MCPServer("fake")

    @mcp.tool()
    async def whoami(ctx: Context) -> dict:
        """[ANY ROLE] who am I"""
        return {"username": "alice", "role": "CLIENT"}

    @mcp.tool()
    async def echo(text: str) -> str:
        """echo text back"""
        return text

    @mcp.tool()
    async def boom() -> str:
        """always fails"""
        raise RuntimeError("tool exploded")

    inner = mcp.streamable_http_app(stateless_http=True, json_response=True)

    async def app(scope, receive, send):
        if scope["type"] == "http":
            headers = {k.decode().lower(): v.decode() for k, v in scope["headers"]}
            auth = headers.get("authorization")
            fake.seen_auth.append(auth)
            if auth != f"Bearer {valid_token}":
                await JSONResponse({"error": "unauthorized"}, status_code=401)(scope, receive, send)
                return
        await inner(scope, receive, send)

    # lifespan must reach the inner app so its session manager starts
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(_Wrapper(app, inner), host="127.0.0.1", port=port, log_level="warning"))
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    for _ in range(100):
        if server.started:
            break
        time.sleep(0.05)
    fake.url = f"http://127.0.0.1:{port}/mcp"
    try:
        yield fake
    finally:
        server.should_exit = True
        thread.join(timeout=5)


class _Wrapper:
    def __init__(self, app, inner):
        self.app, self.inner = app, inner

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":
            await self.inner(scope, receive, send)
        else:
            await self.app(scope, receive, send)
