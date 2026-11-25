"""In-memory store of write actions waiting for the user's confirmation (single instance)."""
from __future__ import annotations

import secrets
import time
from dataclasses import dataclass
from typing import Any, Callable


class PendingError(Exception):
    pass


class NotFound(PendingError):
    pass


class NotOwner(PendingError):
    pass


class Expired(PendingError):
    pass


class AlreadyUsed(PendingError):
    pass


@dataclass(frozen=True)
class PendingAction:
    id: str
    user: str
    tool: str
    params: dict[str, Any]
    expires_at: float


class PendingStore:
    def __init__(self, ttl_seconds: int = 300, clock: Callable[[], float] = time.monotonic) -> None:
        self._ttl = ttl_seconds
        self._clock = clock
        self._items: dict[str, PendingAction] = {}
        self._used: set[str] = set()

    def create(self, user: str, tool: str, params: dict[str, Any]) -> PendingAction:
        self._purge()
        action = PendingAction(secrets.token_urlsafe(16), user, tool, dict(params), self._clock() + self._ttl)
        self._items[action.id] = action
        return action

    def consume(self, action_id: str, user: str) -> PendingAction:
        """Return the action once. Ownership is checked first so a stranger cannot burn it."""
        action = self._items.get(action_id)
        if action is None:
            raise NotFound(action_id)
        if action.user != user:
            raise NotOwner(action_id)
        if action_id in self._used:
            raise AlreadyUsed(action_id)
        if self._clock() >= action.expires_at:
            raise Expired(action_id)
        self._used.add(action_id)
        return action

    def _purge(self) -> None:
        """Forget entries that expired more than one TTL ago (keeps Expired distinguishable from NotFound)."""
        cutoff = self._clock() - self._ttl
        for aid in [a for a, item in self._items.items() if item.expires_at < cutoff]:
            del self._items[aid]
            self._used.discard(aid)
