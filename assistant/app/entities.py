"""Pulls displayable entities (freelancers, projects) out of an MCP tool result.

Only whitelisted fields leave this module: the browser gets kind, id, label and, for
freelancers, the public username used to link to the public profile.
"""

from __future__ import annotations

from typing import Any

MAX_ENTITIES = 6
_MAX_LABEL = 120


def _label(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    text = value.strip()
    return text[:_MAX_LABEL] if text else None


def _walk(node: Any, depth: int = 0):
    if depth > 4:
        return
    if isinstance(node, dict):
        yield node
        for value in node.values():
            if isinstance(value, (dict, list)):
                yield from _walk(value, depth + 1)
    elif isinstance(node, list):
        for item in node:
            yield from _walk(item, depth + 1)


def _freelancer(item: dict[str, Any]) -> dict[str, Any] | None:
    # freelancer_card (search_freelancers): username + displayName, no contact details
    username = item.get("username")
    if not isinstance(username, str) or not username or "displayName" not in item or "role" in item:
        return None
    label = _label(item.get("displayName")) or username
    return {"kind": "freelancer", "id": item.get("id") or 0, "label": label, "username": username}


def _project(item: dict[str, Any]) -> dict[str, Any] | None:
    pid, title = item.get("id"), _label(item.get("title"))
    if isinstance(pid, int) and not isinstance(pid, bool) and title and ("budget" in item or "status" in item):
        return {"kind": "project", "id": pid, "label": title}
    # applications and conversations reference their project by id + title
    pid, title = (
        item.get("project_id", item.get("projectId")),
        _label(item.get("project_title", item.get("projectTitle"))),
    )
    if isinstance(pid, int) and not isinstance(pid, bool) and title:
        return {"kind": "project", "id": pid, "label": title}
    return None


def extract_entities(structured: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    seen: set[tuple[str, Any]] = set()
    for item in _walk(structured):
        entity = _freelancer(item) or _project(item)
        if entity is None:
            continue
        key = (entity["kind"], entity.get("username") or entity["id"])
        if key in seen:
            continue
        seen.add(key)
        out.append(entity)
        if len(out) >= MAX_ENTITIES:
            break
    return out
