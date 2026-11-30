"""Turns policies, help articles and catalogue entries into the chunks that are indexed.

A chunk is one section a citation can point to: a policy clause, a help section or a catalogue entry.
"""

import hashlib
import re
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass, replace
from datetime import date

from corpus.catalogue import Entry
from corpus.policies import CLAUSE_ID, HEADING

SEPARATOR = " › "

HELP_HEADING = re.compile(r"^## (H(?:-[A-Z0-9]+)+-\d+) (.+?)\s*$")
FRONT_MATTER = re.compile(r"\A---\n.*?\n---\n", re.DOTALL)
COMMENT = re.compile(r"<!--.*?-->", re.DOTALL)
PARAGRAPH_BREAK = re.compile(r"\n\s*\n")
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
DEFAULT_EMAIL = "contact@ergohub.local"


@dataclass(frozen=True)
class Chunk:
    kind: str  # policy | help | capability
    ref: str
    clause_id: str | None
    heading_path: str
    title: str
    url: str
    audiences: list[str]
    effective_from: date
    effective_to: date | None
    body: str
    # Questions this section answers, searched beside its text and never shown.
    questions: tuple[str, ...] = ()


def embed_text(c: Chunk) -> str:
    return c.heading_path + "\n" + c.body


def section_hash(c: Chunk) -> str:
    """Identifies the text the questions of a section were written from.

    The contact address is configured per installation, so any address counts as the default one.
    """
    return hashlib.sha256(EMAIL.sub(DEFAULT_EMAIL, embed_text(c)).encode()).hexdigest()[:16]


def chunk_policy(markdown: str, meta: Mapping) -> list[Chunk]:
    """One chunk per ``### <ID> <title>`` clause; ``#`` and ``##`` headings only group clauses.

    Text outside the clauses (the summary on top) is not indexed: nothing could cite it.
    ``meta`` holds ``ref``, ``title``, ``url``, ``audiences``, ``effective_from`` and optionally
    ``effective_to`` of the policy version.
    """
    chunks = []
    for heading, body in _sections(markdown, level=3):
        if heading is None or not heading.startswith("### "):
            continue
        match = HEADING.match(heading)
        if match is None or not CLAUSE_ID.match(match[1]):
            raise ValueError(f"{meta['ref']}: heading without a clause id: {heading}")
        clause_id, title = match[1], match[2]
        chunks.append(
            _document_chunk(
                "policy",
                meta,
                clause_id=clause_id,
                section=f"{clause_id} {title}",
                url=f"{meta['url']}#{clause_id}",
                body=body,
            )
        )
    return chunks


def chunk_help(markdown: str, meta: Mapping) -> list[Chunk]:
    """One chunk per ``## H-… <title>`` section; ``meta`` as in ``chunk_policy``.

    Any other text would silently be missing from the index, so only the ``#`` title may stand
    outside the sections.
    """
    chunks = []
    for heading, body in _sections(markdown, level=2):
        if heading is None or heading.startswith("# "):
            if body:
                raise ValueError(f"{meta['ref']}: text outside a help section: {body[:60]}")
            continue
        match = HELP_HEADING.match(heading)
        if match is None:
            raise ValueError(f"{meta['ref']}: heading without a help id: {heading}")
        chunks.append(
            _document_chunk(
                "help", meta, clause_id=match[1], section=match[2], url=meta["url"], body=body
            )
        )
    return chunks


def chunk_capability(entry: Entry, catalogue_url: str) -> Chunk:
    """The whole entry as one chunk, without its route, endpoint, tool and error codes.

    The catalogue describes current behaviour and has no versions, hence no effective dates.
    """
    return Chunk(
        kind="capability",
        ref=entry.id,
        clause_id=None,
        heading_path=entry.title,
        title=entry.title,
        url=catalogue_url,
        # What a visitor may do is public; otherwise only the entry's own roles read it.
        audiences=["PUBLIC"] if "ANONYMOUS" in entry.roles else list(entry.roles),
        effective_from=date.min,
        effective_to=None,
        body="\n".join(entry.steps),
    )


def split_long(chunk: Chunk, max_tokens: int, count_tokens: Callable[[str], int]) -> list[Chunk]:
    """Split a chunk whose embedded text exceeds ``max_tokens``, between paragraphs only.

    Every part keeps the heading path. A single paragraph over the limit stays whole.
    """
    if count_tokens(embed_text(chunk)) <= max_tokens:
        return [chunk]
    parts: list[Chunk] = []
    for paragraph in PARAGRAPH_BREAK.split(chunk.body):
        if parts:
            joined = replace(parts[-1], body=f"{parts[-1].body}\n\n{paragraph}")
            if count_tokens(embed_text(joined)) <= max_tokens:
                parts[-1] = joined
                continue
        parts.append(replace(chunk, body=paragraph))
    return parts


def _sections(markdown: str, level: int) -> Iterator[tuple[str | None, str]]:
    """``(heading, body)`` pairs, cut at headings of ``level`` or above; comments are removed.

    The first pair has no heading and holds what precedes the first one.
    """
    text = COMMENT.sub("", FRONT_MATTER.sub("", markdown.replace("\r\n", "\n")))
    boundary = re.compile(rf"^#{{1,{level}}} ")
    heading: str | None = None
    lines: list[str] = []
    for line in text.split("\n"):
        if boundary.match(line):
            yield heading, "\n".join(lines).strip()
            heading, lines = line, []
        else:
            lines.append(line)
    yield heading, "\n".join(lines).strip()


def _document_chunk(
    kind: str, meta: Mapping, *, clause_id: str, section: str, url: str, body: str
) -> Chunk:
    return Chunk(
        kind=kind,
        ref=meta["ref"],
        clause_id=clause_id,
        heading_path=meta["title"] + SEPARATOR + section,
        title=meta["title"],
        url=url,
        audiences=list(meta["audiences"]),
        effective_from=meta["effective_from"],
        effective_to=meta.get("effective_to"),
        body=body,
    )
