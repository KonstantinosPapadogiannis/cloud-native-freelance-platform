"""The golden question set (``eval/golden/``): what retrieval should find for each question."""

import hashlib
import json
from dataclasses import dataclass, fields
from datetime import date
from pathlib import Path

import yaml

from app.chunking import chunk_help, chunk_policy
from corpus.catalogue import REPO, CatalogueError, visible_audiences
from corpus.policies import parse_policy

GOLDEN = Path(__file__).parent / "golden"
SPLITS = ("dev", "test")
KINDS = ("answerable", "unanswerable", "cross_role")
AUTHORS = ("owner", "builder")


class GoldenError(ValueError):
    pass


@dataclass
class Question:
    id: str
    role: str
    question: str
    expected: list[str]
    unanswerable: bool
    kind: str
    author: str


FIELDS = {f.name for f in fields(Question)}


def load_golden(path: Path) -> list[Question]:
    """Load and validate one split, one JSON object per line."""
    questions: list[Question] = []
    seen: set[str] = set()
    for number, text in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        question = _question(f"{path.name}:{number}", text)
        if question.id in seen:
            raise GoldenError(f"{path.name}:{number}: duplicate id {question.id}")
        seen.add(question.id)
        questions.append(question)
    return questions


def corpus_audiences(docs: Path = REPO / "docs") -> dict[str, set[str]]:
    """Every id a question may expect (policy clause or help section) and who may read it."""
    audiences: dict[str, set[str]] = {}
    for path in sorted(docs.glob("policies/*/*.md")):
        policy = parse_policy(path)
        if policy.meta["status"] != "published":
            continue
        _add(audiences, chunk_policy(path.read_text(encoding="utf-8"), _meta(path, policy.meta)))
    for path in sorted(docs.glob("help/*/*.md")):
        text = path.read_text(encoding="utf-8")
        head = yaml.safe_load(text.split("---\n")[1])
        _add(audiences, chunk_help(text, _meta(path, head)))
    return audiences


def split_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def frozen_hash(path: Path) -> str:
    """The hash recorded in a ``sha256sum`` style file."""
    return path.read_text(encoding="utf-8").split()[0]


def _add(audiences: dict[str, set[str]], chunks) -> None:
    for chunk in chunks:
        audiences.setdefault(chunk.clause_id, set()).update(chunk.audiences)


def _meta(path: Path, head: dict) -> dict:
    """What the chunkers need; only ids and audiences are read back."""
    return {
        "ref": path.as_posix(),
        "title": head["title"],
        "url": "",
        "audiences": head["audiences"],
        "effective_from": date.min,
    }


def _question(where: str, text: str) -> Question:
    try:
        item = json.loads(text)
    except json.JSONDecodeError as error:
        raise GoldenError(f"{where}: not JSON: {error}") from error
    if not isinstance(item, dict) or set(item) != FIELDS:
        raise GoldenError(f"{where}: expected exactly the fields {sorted(FIELDS)}")
    q = Question(**item)
    if not all(isinstance(v, str) and v.strip() for v in (q.id, q.question)):
        raise GoldenError(f"{where}: id and question need text")
    try:
        visible_audiences(q.role)
    except CatalogueError as error:
        raise GoldenError(f"{where}: {error}") from error
    if q.kind not in KINDS or q.author not in AUTHORS:
        raise GoldenError(f"{where}: unknown kind or author")
    if not isinstance(q.unanswerable, bool) or q.unanswerable != (q.kind != "answerable"):
        raise GoldenError(f"{where}: only answerable questions are not unanswerable")
    if not isinstance(q.expected, list) or len(set(q.expected)) != len(q.expected):
        raise GoldenError(f"{where}: expected must be a list of distinct ids")
    if bool(q.expected) == q.unanswerable:
        raise GoldenError(f"{where}: expected ids go with answerable questions only")
    return q
