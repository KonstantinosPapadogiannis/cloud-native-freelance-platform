from __future__ import annotations

import logging

import pytest

from app.limits import RateLimited, RateLimiter, audit


class Clock:
    def __init__(self) -> None:
        self.now = 86400.0 * 10

    def __call__(self) -> float:
        return self.now


def test_per_minute_limit_then_recovers():
    clock = Clock()
    rl = RateLimiter(3, 100, clock)
    for _ in range(3):
        rl.check("alice")
    with pytest.raises(RateLimited) as exc:
        rl.check("alice")
    assert exc.value.kind == "rate"
    rl.check("bob")  # other users are independent
    clock.now += 61
    rl.check("alice")


def test_daily_limit_resets_next_day():
    clock = Clock()
    rl = RateLimiter(100, 5, clock)
    for _ in range(5):
        rl.check("alice")
        clock.now += 61
    with pytest.raises(RateLimited) as exc:
        rl.check("alice")
    assert exc.value.kind == "daily"
    clock.now += 86400
    rl.check("alice")


def test_audit_log_has_no_token_or_free_text_params(caplog):
    with caplog.at_level(logging.INFO, logger="ergohub.assistant.audit"):
        audit("alice", "apply_to_project", "confirmed", 12.7)
    line = caplog.records[0].getMessage()
    assert line == "tool_call user=alice tool=apply_to_project status=confirmed ms=12"
    assert "Bearer" not in line and "eyJ" not in line
