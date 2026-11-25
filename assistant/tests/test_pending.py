from __future__ import annotations

import pytest

from app.pending import AlreadyUsed, Expired, NotFound, NotOwner, PendingStore


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def make():
    clock = Clock()
    return PendingStore(300, clock), clock


def test_create_and_consume_once():
    store, _ = make()
    action = store.create("alice", "apply_to_project", {"project_id": 3})
    assert action.id and action.user == "alice" and action.params == {"project_id": 3}
    assert store.consume(action.id, "alice") == action
    with pytest.raises(AlreadyUsed):
        store.consume(action.id, "alice")


def test_other_user_cannot_consume_and_does_not_burn_it():
    store, _ = make()
    action = store.create("alice", "post_project", {})
    with pytest.raises(NotOwner):
        store.consume(action.id, "mallory")
    assert store.consume(action.id, "alice").id == action.id


def test_expired_after_ttl():
    store, clock = make()
    action = store.create("alice", "post_project", {})
    clock.now += 301
    with pytest.raises(Expired):
        store.consume(action.id, "alice")


def test_unknown_id():
    store, _ = make()
    with pytest.raises(NotFound):
        store.consume("nope", "alice")


def test_ids_are_unique_and_params_are_copied():
    store, _ = make()
    params = {"a": 1}
    a, b = store.create("u", "t", params), store.create("u", "t", params)
    params["a"] = 2
    assert a.id != b.id and a.params == {"a": 1}


def test_old_entries_are_purged():
    store, clock = make()
    old = store.create("alice", "t", {})
    clock.now += 700
    store.create("alice", "t", {})
    with pytest.raises(NotFound):
        store.consume(old.id, "alice")
