"""Builds a new index from the corpus the backend sends."""

import hashlib
import logging
from dataclasses import dataclass, replace
from datetime import date
from typing import Annotated, Literal

import psycopg
from pydantic import BaseModel, Field

from app import builds
from app.chunking import Chunk, chunk_capability, chunk_help, chunk_policy, embed_text, split_long
from app.embedding import Embedder
from corpus.catalogue import Entry

log = logging.getLogger(__name__)


class IngestItem(BaseModel):
    """A policy version or help article as Markdown in ``body``, or one catalogue entry.

    A capability is described by ``meta`` (``roles`` and ``steps``); its audiences follow from the roles,
    and its ``body``, ``audiences`` and dates are not used. ``questions`` maps a clause or help id of a
    policy or help item to the questions that section answers.
    """

    kind: Literal["policy", "help", "capability"]
    ref: str = Field(min_length=1)
    title: str = Field(min_length=1)
    url: str = Field(min_length=1)
    audiences: list[str] = Field(min_length=1)
    effective_from: date | None = None
    effective_to: date | None = None
    body: str = ""
    meta: dict = Field(default_factory=dict)
    questions: dict[str, list[Annotated[str, Field(min_length=1)]]] = Field(default_factory=dict)


class IngestRequest(BaseModel):
    corpus_hash: str = Field(min_length=1)
    model: str = Field(min_length=1)
    items: list[IngestItem] = Field(min_length=1)


class CapabilityMeta(BaseModel):
    roles: list[str] = Field(min_length=1)
    steps: list[str] = Field(min_length=1)


@dataclass(frozen=True)
class IngestResult:
    build_id: int
    chunks: int
    reused: bool


def ingest(conn: psycopg.Connection, embedder: Embedder, request: IngestRequest) -> IngestResult:
    """Index ``request`` and make it the active build, unless the active build already holds it.

    On any error the new build is marked ``failed``, the active one stays, and the error is raised.
    """
    if not conn.autocommit:
        raise ValueError("ingest needs an autocommit connection")
    if request.model != embedder.name:
        raise ValueError(f"request is for model {request.model}, the embedder is {embedder.name}")

    with builds.exclusive(conn):
        try:
            chunks = _chunks(request.items, embedder)
        except Exception:
            _give_up(conn, builds.start_build(
                conn, embedder.name, embedder.dimension, request.corpus_hash))
            raise
        texts = [embed_text(c) for c in chunks]
        # The backend hashes the corpus files only; a change in how chunks are cut or what is
        # embedded must also give a new build.
        asked = [q for c in chunks for q in c.questions]
        # Without questions the key is that of the texts alone.
        key = request.corpus_hash + "+" + _digest(
            texts + [repr(c.questions) for c in chunks if c.questions])
        active = builds.active_build(conn)
        if active is not None and active[1:3] == (key, request.model):
            return IngestResult(build_id=active[0], chunks=active[3], reused=True)

        build_id = builds.start_build(conn, embedder.name, embedder.dimension, key)
        try:
            vectors = embedder.embed(texts, "passage")
            question_vectors = embedder.embed(asked, "query") if asked else []
            builds.add_chunks(conn, build_id, chunks, vectors, question_vectors)
            builds.activate(conn, build_id)
        except Exception:
            _give_up(conn, build_id)
            raise
    log.info("build %s active with %s chunks of %s", build_id, len(chunks), embedder.name)
    return IngestResult(build_id=build_id, chunks=len(chunks), reused=False)


def _digest(texts: list[str]) -> str:
    digest = hashlib.sha256()
    for text in texts:
        digest.update(text.encode())
        digest.update(b"\0")
    return digest.hexdigest()[:16]


def _chunks(items: list[IngestItem], embedder: Embedder) -> list[Chunk]:
    chunks = [
        part
        for item in items
        for chunk in chunk_item(item)
        for part in split_long(chunk, embedder.max_tokens, embedder.count_tokens)
    ]
    if not chunks:
        raise ValueError("the corpus has nothing to index")
    return chunks


def chunk_item(item: IngestItem) -> list[Chunk]:
    """The sections of one item, each with its questions; ``ValueError`` for questions without a section."""
    if item.kind == "capability":
        meta = CapabilityMeta.model_validate(item.meta)
        entry = Entry(
            id=item.ref, roles=meta.roles, title=item.title, steps=meta.steps,
            route=None, preconditions=[], endpoint=None, mcp_tool=None, clauses=[],
        )
        return [chunk_capability(entry, item.url)]
    if item.effective_from is None:
        raise ValueError(f"{item.ref}: effective_from is missing")
    chunk = chunk_policy if item.kind == "policy" else chunk_help
    chunks = chunk(item.body, item.model_dump(exclude={"kind", "body", "meta", "questions"}))
    unknown = set(item.questions) - {c.clause_id for c in chunks}
    if unknown:
        raise ValueError(f"{item.ref}: questions for missing sections {', '.join(sorted(unknown))}")
    return [replace(c, questions=tuple(item.questions.get(c.clause_id, ()))) for c in chunks]


def _give_up(conn: psycopg.Connection, build_id: int) -> None:
    try:
        builds.mark_failed(conn, build_id)
    except psycopg.Error:
        # The cause of the failure matters more than this second one.
        log.exception("build %s could not be marked as failed", build_id)
