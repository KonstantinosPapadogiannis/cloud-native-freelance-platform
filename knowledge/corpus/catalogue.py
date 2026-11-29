"""Capability catalogue: what each role can do, and where (``docs/capabilities/``)."""

import json
import re
from dataclasses import dataclass, fields
from pathlib import Path

import yaml

REPO = Path(__file__).resolve().parents[2]
CAPABILITIES = REPO / "docs" / "capabilities"
ERROR_CODES = REPO / "src/main/java/dit/hua/gr/backend/exception/ErrorCode.java"

EXCLUSIONS_FILE = "exclusions.yml"
EXCLUSION_PREFIXES = ("endpoint:", "route:", "tool:")


class CatalogueError(ValueError):
    pass


@dataclass
class Entry:
    id: str
    roles: list[str]
    title: str
    route: str | None
    steps: list[str]
    preconditions: list[str]
    endpoint: str | None
    mcp_tool: str | None
    clauses: list[str]


FIELDS = {f.name for f in fields(Entry)}
REQUIRED_TEXT = ("id", "title")
OPTIONAL_TEXT = ("route", "endpoint", "mcp_tool")
TEXT_LISTS = ("roles", "steps", "preconditions", "clauses")


def load_catalogue(dir: Path) -> list[Entry]:
    """Load and validate every entry of the ``*.yml`` files in ``dir``, in file name order."""
    roles = set(_audiences())
    error_codes = _error_codes()
    entries: list[Entry] = []
    seen: set[str] = set()
    for path in sorted(dir.glob("*.yml")):
        if path.name == EXCLUSIONS_FILE:
            continue
        for item in _read_list(path):
            entry = _entry(path, item)
            if entry.id in seen:
                raise CatalogueError(f"{path.name}: duplicate id {entry.id}")
            if not entry.roles or set(entry.roles) - roles:
                raise CatalogueError(
                    f"{path.name}: {entry.id}: unknown or missing role in {entry.roles}"
                )
            unknown = [code for code in entry.preconditions if code not in error_codes]
            if unknown:
                raise CatalogueError(
                    f"{path.name}: {entry.id}: preconditions not in ErrorCode: {', '.join(unknown)}"
                )
            seen.add(entry.id)
            entries.append(entry)
    return entries


def load_exclusions(path: Path) -> dict[str, str]:
    """Load the deliberately uncatalogued endpoints, routes and tools, each with its reason."""
    exclusions: dict[str, str] = {}
    for item in _read_list(path):
        if not isinstance(item, dict) or set(item) != {"key", "reason"}:
            raise CatalogueError(f"{path.name}: expected 'key' and 'reason', got {item!r}")
        key, reason = item["key"], item["reason"]
        if not isinstance(key, str) or not key.startswith(EXCLUSION_PREFIXES):
            raise CatalogueError(f"{path.name}: key {key!r} needs one of {EXCLUSION_PREFIXES}")
        if not _is_text(reason):
            raise CatalogueError(f"{path.name}: {key}: reason is missing")
        if key in exclusions:
            raise CatalogueError(f"{path.name}: duplicate key {key}")
        exclusions[key] = reason
    return exclusions


def visible_audiences(role: str | None) -> set[str]:
    """Audiences a caller may read; ``None`` is an anonymous visitor."""
    audiences = _audiences()
    name = "ANONYMOUS" if role is None else role
    if name not in audiences:
        raise CatalogueError(f"unknown role {name}")
    return set(audiences[name])


def _audiences() -> dict[str, list[str]]:
    return json.loads((CAPABILITIES / "audiences.json").read_text(encoding="utf-8"))


def _error_codes() -> set[str]:
    source = ERROR_CODES.read_text(encoding="utf-8")
    source = re.sub(r"/\*.*?\*/|//[^\n]*", "", source, flags=re.DOTALL)
    body = re.search(r"enum\s+ErrorCode\s*\{([^;}]*)", source)
    if body is None:
        raise CatalogueError(f"no ErrorCode enum in {ERROR_CODES}")
    return set(re.findall(r"[A-Z][A-Z0-9_]*", body.group(1)))


def _read_list(path: Path) -> list:
    content = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(content, list):
        raise CatalogueError(f"{path.name}: expected a YAML list")
    return content


def _entry(path: Path, item: object) -> Entry:
    if not isinstance(item, dict) or set(item) != FIELDS:
        found = set(item) if isinstance(item, dict) else set()
        raise CatalogueError(
            f"{path.name}: {item.get('id') if isinstance(item, dict) else item!r}: "
            f"missing fields {sorted(FIELDS - found)}, unknown fields {sorted(found - FIELDS)}"
        )
    wrong = (
        [name for name in REQUIRED_TEXT if not _is_text(item[name])]
        + [name for name in OPTIONAL_TEXT if item[name] is not None and not _is_text(item[name])]
        + [
            name
            for name in TEXT_LISTS
            if not isinstance(item[name], list) or not all(map(_is_text, item[name]))
        ]
    )
    if wrong:
        raise CatalogueError(f"{path.name}: {item['id']}: invalid value for {', '.join(wrong)}")
    return Entry(**item)


def _is_text(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())
