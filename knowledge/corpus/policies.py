"""Policy files: format, lock hashes and enforcement references (``docs/policies/``)."""

import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path

import yaml

POLICIES = Path("docs") / "policies"
LOCK_FILE = "policies.lock"

STATUSES = ("draft", "published")
LEGAL_REVIEWS = ("pending", "reviewed")
TAGS = ("enforced", "obligation", "commitment")
META_FIELDS = (
    "slug",
    "title",
    "version",
    "status",
    "effective_from",
    "audiences",
    "legal_review",
    "change_summary",
)

CLAUSE_ID = re.compile(r"^[A-Z]+-\d+(\.\d+)*$")
HEADING = re.compile(r"^### (\S+) (.+?)\s*$")
MARKER = re.compile(r"^<!--\s*tag:\s*([^;]*?)\s*(?:;\s*enforced-by:\s*(.+?)\s*)?-->\s*$")
PLACEHOLDER = re.compile(r"\{\{[A-Z_]+\}\}")
# Filled by the backend from configuration when a text is served or indexed.
CONFIGURED = {"{{CONTACT_EMAIL}}"}


class PolicyError(ValueError):
    pass


@dataclass
class Clause:
    id: str
    title: str
    tag: str
    enforced_by: str | None
    body: str


@dataclass
class PolicyVersion:
    meta: dict
    clauses: list[Clause]


def parse_policy(path: Path) -> PolicyVersion:
    """Parse one policy file; raises ``PolicyError`` on a structural problem."""
    text = path.read_text(encoding="utf-8")
    if not text.startswith("---\n"):
        raise PolicyError("missing front matter")
    head, sep, rest = text[4:].partition("\n---\n")
    if not sep:
        raise PolicyError("unterminated front matter")
    meta = yaml.safe_load(head)
    if not isinstance(meta, dict):
        raise PolicyError("front matter is not a mapping")
    return PolicyVersion(meta=meta, clauses=_clauses(rest))


def _clauses(text: str) -> list[Clause]:
    clauses: list[Clause] = []
    current: dict | None = None
    for line in text.splitlines():
        heading = HEADING.match(line)
        if heading:
            current = {"id": heading[1], "title": heading[2], "marker": None, "body": []}
            clauses.append(current)  # type: ignore[arg-type]
        elif current is not None:
            marker = MARKER.match(line) if current["marker"] is None else None
            if marker and not current["body"]:
                current["marker"] = (marker[1], marker[2])
            else:
                current["body"].append(line)
    result = []
    for c in clauses:  # type: ignore[assignment]
        tag, by = c["marker"] or ("", None)
        result.append(Clause(c["id"], c["title"], tag, by, "\n".join(c["body"]).strip()))
    return result


def check_corpus(root: Path, public_deploy: bool) -> list[str]:
    """Check every policy under ``root/docs/policies``; an empty list means ok.

    ``public_deploy`` is passed in by the caller (which reads ``ERGOHUB_PUBLIC_DEPLOY``).
    """
    base = root / POLICIES
    errors: list[str] = []
    lock = _read_lock(base / LOCK_FILE, errors)
    for slug_dir in sorted(p for p in base.glob("*") if p.is_dir()):
        seen_ids: list[tuple[int, set[str]]] = []
        for path in sorted(slug_dir.glob("*.md"), key=_version_key):
            rel = f"{slug_dir.name}/{path.name}"
            try:
                policy = parse_policy(path)
            except (PolicyError, yaml.YAMLError) as e:
                errors.append(f"{rel}: {e}")
                continue
            errors += _check_meta(rel, slug_dir.name, path, policy.meta)
            published = policy.meta.get("status") == "published"
            if published:
                errors += _check_lock(rel, path, lock)
                if public_deploy:
                    errors += _check_placeholders(rel, path)
            errors += _check_clauses(rel, root, policy.clauses)
            if published and isinstance(policy.meta.get("version"), int):
                seen_ids.append((policy.meta["version"], {c.id for c in policy.clauses}))
        errors += _check_id_reuse(slug_dir.name, sorted(seen_ids, key=lambda v: v[0]))
    return errors


def _version_key(path: Path) -> tuple[int, str]:
    return (int(path.stem), path.name) if path.stem.isdigit() else (10**9, path.name)


def _read_lock(path: Path, errors: list[str]) -> dict[str, str]:
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        errors.append(f"{LOCK_FILE}: invalid JSON ({e})")
        return {}
    return data if isinstance(data, dict) else {}


def _check_meta(rel: str, slug: str, path: Path, meta: dict) -> list[str]:
    errors = [f"{rel}: missing front matter field {f}" for f in META_FIELDS if f not in meta]
    if meta.get("slug", slug) != slug:
        errors.append(f"{rel}: slug {meta['slug']} does not match its directory")
    if "version" in meta and (not isinstance(meta["version"], int) or f"{meta['version']}" != path.stem):
        errors.append(f"{rel}: version {meta['version']} does not match the file name")
    if "status" in meta and meta["status"] not in STATUSES:
        errors.append(f"{rel}: unknown status {meta['status']}")
    if "legal_review" in meta and meta["legal_review"] not in LEGAL_REVIEWS:
        errors.append(f"{rel}: unknown legal_review {meta['legal_review']}")
    if "audiences" in meta and not (isinstance(meta["audiences"], list) and meta["audiences"]):
        errors.append(f"{rel}: audiences must be a non-empty list")
    return errors


def _check_lock(rel: str, path: Path, lock: dict[str, str]) -> list[str]:
    key = rel.removesuffix(".md")
    if key not in lock:
        return [f"{rel}: published version has no lock entry in {LOCK_FILE}"]
    if hashlib.sha256(path.read_bytes()).hexdigest() != lock[key]:
        return [f"{rel}: published file changed after it was locked ({LOCK_FILE}); add a new version"]
    return []


def _check_placeholders(rel: str, path: Path) -> list[str]:
    found = sorted(set(PLACEHOLDER.findall(path.read_text(encoding="utf-8"))) - CONFIGURED)
    return [f"{rel}: placeholder {p} must be filled before a public deploy" for p in found]


def _check_clauses(rel: str, root: Path, clauses: list[Clause]) -> list[str]:
    errors: list[str] = []
    ids: set[str] = set()
    for c in clauses:
        if not CLAUSE_ID.match(c.id):
            errors.append(f"{rel}: malformed clause id {c.id}")
        if c.id in ids:
            errors.append(f"{rel}: duplicate clause id {c.id}")
        ids.add(c.id)
        if c.tag not in TAGS:
            errors.append(f"{rel}: {c.id}: missing or unknown tag '{c.tag}'")
        elif c.tag == "enforced":
            errors += _check_reference(rel, root, c)
    return errors


def _check_reference(rel: str, root: Path, clause: Clause) -> list[str]:
    if not clause.enforced_by or "#" not in clause.enforced_by:
        return [f"{rel}: {clause.id}: enforced clause needs enforced-by: <path>#<method>"]
    path, _, method = clause.enforced_by.partition("#")
    target = (root / path).resolve()
    if root.resolve() not in target.parents or not target.is_file():
        return [f"{rel}: {clause.id}: enforced-by file {path} does not exist"]
    if not re.search(rf"\b{re.escape(method)}\b", target.read_text(encoding="utf-8")):
        return [f"{rel}: {clause.id}: {method} not found in {path}"]
    return []


def _check_id_reuse(slug: str, versions: list[tuple[int, set[str]]]) -> list[str]:
    errors: list[str] = []
    retired: set[str] = set()
    previous: set[str] = set()
    for version, ids in versions:
        for clause_id in sorted(ids & retired):
            errors.append(f"{slug}/{version}.md: clause id {clause_id} was removed earlier and is reused")
        retired |= previous - ids
        previous = ids
    return errors
