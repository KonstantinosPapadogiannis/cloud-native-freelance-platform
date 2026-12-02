"""Role scoping and read/write classification of MCP tools.

`tool_policy.json` is the single source of truth. A tool that is not listed there is
neither exposed to the model nor executable: an unclassified tool can never run by accident.
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from pathlib import Path
from typing import Protocol, TypeVar

_POLICY: dict[str, dict] = json.loads((Path(__file__).with_name("tool_policy.json")).read_text("utf-8"))


class _Named(Protocol):
    @property
    def name(self) -> str: ...


T = TypeVar("T", bound=_Named)


def is_allowed(tool: str, role: str) -> bool:
    entry = _POLICY.get(tool)
    return entry is not None and role in entry["roles"]


def is_write(tool: str) -> bool:
    """Unknown tools count as writes, so they are never auto-executed."""
    entry = _POLICY.get(tool)
    return True if entry is None else bool(entry["write"])


def tools_for_role(role: str, all_tools: Iterable[T]) -> list[T]:
    return [t for t in all_tools if is_allowed(t.name, role)]


def classified_tools() -> dict[str, dict]:
    return dict(_POLICY)
