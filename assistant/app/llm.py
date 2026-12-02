"""Thin boundary over the Anthropic streaming API, so the agent loop can be tested with a fake."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol, cast

import anthropic
from anthropic.types import MessageParam, ToolUnionParam

Effort = Literal["low", "medium", "high", "xhigh", "max"]


@dataclass(frozen=True)
class ToolCall:
    id: str
    name: str
    input: dict[str, Any]


@dataclass(frozen=True)
class TextDelta:
    text: str


@dataclass(frozen=True)
class TurnEnd:
    """Final state of one model turn.

    `content` is the assistant content exactly as returned (thinking blocks included),
    to be replayed unchanged as the assistant message of the next request.
    """

    content: list[Any]
    tool_calls: list[ToolCall] = field(default_factory=list)
    stop_reason: str | None = None
    input_tokens: int = 0
    output_tokens: int = 0


TurnEvent = TextDelta | TurnEnd


class LlmError(Exception):
    """Model call failed; `code` is a stable identifier the agent maps to a Greek message."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class LlmClient(Protocol):
    def stream_turn(
        self,
        *,
        system: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
        max_tokens: int,
    ) -> AsyncGenerator[TurnEvent, None]: ...


class AnthropicLlm:
    def __init__(self, api_key: str, model: str, effort: Effort = "medium") -> None:
        self._client = anthropic.AsyncAnthropic(api_key=api_key)
        self._model = model
        self._effort = effort

    async def stream_turn(
        self,
        *,
        system: str,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
        max_tokens: int,
    ) -> AsyncGenerator[TurnEvent, None]:
        try:
            async with self._client.messages.stream(
                model=self._model,
                max_tokens=max_tokens,
                system=system,
                # plain dicts in this module's API; the SDK types are TypedDicts of the same shape
                messages=cast("list[MessageParam]", messages),
                tools=cast("list[ToolUnionParam]", tools),
                output_config={"effort": self._effort},
            ) as stream:
                async for event in stream:
                    if event.type == "text":
                        yield TextDelta(event.text)
                final = await stream.get_final_message()
        except anthropic.RateLimitError:
            raise LlmError("llm_rate_limited") from None
        except anthropic.AuthenticationError:
            raise LlmError("llm_misconfigured") from None
        except (anthropic.APIConnectionError, anthropic.InternalServerError):
            raise LlmError("llm_unavailable") from None
        except anthropic.APIStatusError as exc:
            raise LlmError("llm_unavailable" if exc.status_code == 529 else "llm_error") from None

        calls = [
            ToolCall(b.id, b.name, dict(b.input) if isinstance(b.input, dict) else {})
            for b in final.content
            if b.type == "tool_use"
        ]
        yield TurnEnd(
            content=list(final.content),
            tool_calls=calls,
            stop_reason=final.stop_reason,
            input_tokens=final.usage.input_tokens,
            output_tokens=final.usage.output_tokens,
        )
