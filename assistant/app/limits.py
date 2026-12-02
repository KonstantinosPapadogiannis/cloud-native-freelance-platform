"""Per-user rate limits and the tool-call audit log."""

from __future__ import annotations

import logging
import time
from collections import defaultdict, deque
from collections.abc import Callable

audit_log = logging.getLogger("ergohub.assistant.audit")


class RateLimited(Exception):
    def __init__(self, kind: str) -> None:
        super().__init__(kind)
        self.kind = kind  # "rate" (per minute) or "daily"


class RateLimiter:
    def __init__(self, per_minute: int, daily: int, clock: Callable[[], float] = time.time) -> None:
        self._per_minute, self._daily, self._clock = per_minute, daily, clock
        self._recent: dict[str, deque[float]] = defaultdict(deque)
        self._day: dict[str, tuple[int, int]] = {}

    def check(self, user: str) -> None:
        now = self._clock()
        day = int(now // 86400)
        d_day, d_count = self._day.get(user, (day, 0))
        if d_day != day:
            d_count = 0
        if d_count >= self._daily:
            raise RateLimited("daily")
        window = self._recent[user]
        while window and window[0] <= now - 60:
            window.popleft()
        if len(window) >= self._per_minute:
            raise RateLimited("rate")
        window.append(now)
        self._day[user] = (day, d_count + 1)


def audit(user: str, tool: str, status: str, ms: float) -> None:
    """Log who ran which tool with what outcome. Never the token or the parameters."""
    audit_log.info("tool_call user=%s tool=%s status=%s ms=%d", user, tool, status, int(ms))
