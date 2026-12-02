"""Server-sent events whose producer is stopped, and gets to clean up, when the client leaves."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable

import anyio
from fastapi.responses import StreamingResponse
from starlette.types import Send

Producer = Callable[[Callable[[str], Awaitable[None]]], Awaitable[None]]


async def relay(produce: Producer) -> AsyncIterator[str]:
    """Run `produce` in its own task and yield what it sends.

    The producer holds the MCP session, whose cancel scopes must be closed by the task that opened them.
    A disconnect can leave this generator suspended in another task, so it holds no scope of its own:
    closing it cancels the producer and waits for its cleanup.
    """
    outbox, inbox = anyio.create_memory_object_stream[str](0)

    async def run() -> None:
        with outbox:
            await produce(outbox.send)

    task = asyncio.create_task(run())
    try:
        with inbox:
            async for chunk in inbox:
                yield chunk
        await task
    finally:
        if not task.done():
            task.cancel()
            with anyio.CancelScope(shield=True):
                await asyncio.wait([task])


class ClosingStreamingResponse(StreamingResponse):
    """Starlette leaves the body generator open after a disconnect; close it on every way out."""

    async def stream_response(self, send: Send) -> None:
        try:
            await super().stream_response(send)
        finally:
            with anyio.CancelScope(shield=True):
                await self.body_iterator.aclose()  # type: ignore[attr-defined]
