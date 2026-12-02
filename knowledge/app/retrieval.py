"""Search over the active build, ranked by embedding similarity; a clause named by its id comes first.

Fusing the full lexical ranking with the dense one happens only in front of a reranker. The service
runs without one (``app.main``); the reranked path is what the evaluation compares against.

The audience and date filter is part of every query, so a chunk the caller may not read never leaves
the database.
"""

import re
import unicodedata
from collections.abc import Collection
from dataclasses import dataclass, replace
from datetime import date
from pathlib import Path
from typing import Literal, Protocol

import numpy as np
import psycopg
from pgvector.psycopg import register_vector
from psycopg.rows import class_row

from app import builds
from app.config import Settings
from app.embedding import Embedder

# Candidates taken from each search, and the number of fused ones the reranker reads.
CANDIDATES = 20
# Catalogue entries returned after the policy and help hits. The catalogue restates what help
# articles say as steps, so in one ranking its entries pushed policy and help out of the top hits.
CATALOGUE = 2
DOCUMENTS = ("policy", "help")
KINDS = (*DOCUMENTS, "capability")
# The constant of reciprocal rank fusion: a hit scores 1 / (RRF_K + rank) in every list it is in.
RRF_K = 60

# A clause or help id such as REV-3.2 or H-ACC-SEC-1.
ID = re.compile(r"(?<![\w-])[A-Za-z]+(?:-[A-Za-z]+)*-\d+(?:\.\d+)*")
# Letters and digits only, so nothing of the question can act as a tsquery operator.
WORD = re.compile(r"[^\W_]+")

COLUMNS = "c.id AS chunk_id, c.kind, c.ref, c.clause_id, c.heading_path, c.title, c.url, c.body"

READABLE = """
    c.build_id = %(build)s
    AND c.kind = ANY(%(kinds)s::text[])
    AND c.audiences && %(audiences)s::text[]
    AND c.effective_from <= %(as_of)s
    AND (c.effective_to IS NULL OR c.effective_to > %(as_of)s)
"""

# Exact search: a few hundred chunks need no index, and an index would filter after the search.
# A chunk is as near as the nearest of its text and its questions.
DENSE = f"""
    SELECT {COLUMNS}, 1 - nearest.distance AS score
    FROM knowledge.chunk c
    CROSS JOIN LATERAL (
        SELECT least(c.embedding <=> %(vector)s, min(q.embedding <=> %(vector)s)) AS distance
        FROM knowledge.chunk_question q
        WHERE q.chunk_id = c.id
    ) AS nearest
    WHERE {READABLE}
    ORDER BY nearest.distance, c.id
    LIMIT %(limit)s
"""

# The evidence for an answer is what the texts say; questions only help to find them.
TEXT_SIMILARITY = f"""
    SELECT max(1 - (c.embedding <=> %(vector)s))
    FROM knowledge.chunk c
    WHERE {READABLE}
"""

# A chunk named by its id comes first; the others follow by the rank of their words.
LEXICAL = f"""
    WITH words AS (SELECT to_tsquery('greek', %(words)s) AS q),
    ids AS (SELECT phraseto_tsquery('simple', id) AS q FROM unnest(%(ids)s::text[]) AS id)
    SELECT {COLUMNS}, ts_rank_cd(c.tsv_greek, words.q) AS score
    FROM knowledge.chunk c
    CROSS JOIN words
    CROSS JOIN LATERAL (
        SELECT coalesce(bool_or(c.tsv_simple @@ ids.q), false) AS named FROM ids
    ) AS by_id
    WHERE {READABLE}
      AND (c.tsv_greek @@ words.q OR by_id.named)
    ORDER BY by_id.named DESC, score DESC, c.id
    LIMIT %(limit)s
"""


@dataclass(frozen=True)
class Hit:
    chunk_id: int
    kind: str
    ref: str
    clause_id: str | None
    title: str
    url: str
    body: str
    # Cosine similarity, text rank, fused rank score or reranker score, by the step that returned it.
    score: float


@dataclass(frozen=True)
class SearchResult:
    outcome: Literal["ok", "insufficient_evidence"]
    items: list[Hit]


@dataclass(frozen=True)
class _Candidate(Hit):
    heading_path: str


class Reranker(Protocol):
    def score(self, query: str, passages: list[str]) -> list[float]:
        """The relevance of each passage to ``query``; higher is better."""


def search(
    conn: psycopg.Connection,
    embedder: Embedder,
    reranker: Reranker | None,
    query: str,
    audiences: set[str],
    as_of: date,
    k: int = 5,
    settings: Settings | None = None,
    build: tuple[int, str] | None = None,
) -> SearchResult:
    """The ``k`` best policy and help chunks for ``query`` among those ``audiences`` may read on
    ``as_of``, followed by the ``CATALOGUE`` nearest catalogue entries.

    Similarity ranks a section by the nearest of its text and its questions.

    A reranker reads the policy and help candidates, dense and lexical fused by rank. Without one
    the order is that of similarity, and of the lexical search only the clauses the query names by
    id are fused in: ranking by shared words lowered recall on the dev questions.

    The outcome is ``insufficient_evidence``, without items, when nothing is readable or the best match
    stays below the threshold of ``settings`` (read from the environment when not given): the reranker
    score of the first hit, or without a reranker the highest similarity of a text, catalogue entries
    included. A clause the query names by its id counts as evidence by itself.

    ``build`` is the ``(id, model)`` of the active build when the caller has already read it.

    Raises ``LookupError`` without an active build and ``ValueError`` when the build is of another model.
    """
    active = build or builds.active_build(conn)
    if active is None:
        raise LookupError("no active build")
    build_id, model = active
    if model != embedder.name:
        raise ValueError(f"the active build is of model {model}, the embedder is {embedder.name}")

    query = unicodedata.normalize("NFC", query)
    vector = embedder.embed([query], "query")[0]
    dense = dense_search(conn, build_id, vector, audiences, as_of, kinds=DOCUMENTS)
    lexical = lexical_search(conn, build_id, query, audiences, as_of, kinds=DOCUMENTS)
    entries = dense_search(conn, build_id, vector, audiences, as_of, CATALOGUE, kinds=("capability",))
    settings = settings or Settings()

    if reranker is None:
        ids = {i.upper() for i in ID.findall(query)}
        named = [hit for hit in lexical if (hit.clause_id or "").upper() in ids]
        hits = _fuse(named, dense)
        threshold = settings.min_similarity
        best = best_similarity(conn, build_id, vector, audiences, as_of)
        enough = bool(named) or (best is not None and (threshold is None or best >= threshold))
    else:
        hits = _rerank(reranker, query, _fuse(lexical, dense)[:CANDIDATES])
        threshold = settings.min_rerank_score
        enough = bool(hits) and (threshold is None or hits[0].score >= threshold)

    if not enough:
        return SearchResult("insufficient_evidence", [])
    return SearchResult("ok", [_public(hit) for hit in hits[:k] + entries])


def dense_search(
    conn: psycopg.Connection,
    build_id: int,
    vector: np.ndarray,
    audiences: Collection[str],
    as_of: date,
    limit: int = CANDIDATES,
    kinds: Collection[str] = KINDS,
) -> list[_Candidate]:
    """Readable chunks of ``kinds`` nearest to ``vector`` by their text or one of their questions; the
    score is that cosine similarity."""
    register_vector(conn)
    return _select(conn, DENSE, build_id, audiences, as_of, limit, kinds, vector=vector)


def best_similarity(
    conn: psycopg.Connection,
    build_id: int,
    vector: np.ndarray,
    audiences: Collection[str],
    as_of: date,
    kinds: Collection[str] = KINDS,
) -> float | None:
    """The highest cosine similarity between ``vector`` and the text of a readable chunk of ``kinds``."""
    register_vector(conn)
    row = conn.execute(
        TEXT_SIMILARITY,
        {
            "build": build_id,
            "audiences": list(audiences),
            "as_of": as_of,
            "kinds": list(kinds),
            "vector": vector,
        },
    ).fetchone()
    assert row is not None  # an aggregate always returns one row; max() is NULL when nothing matches
    return row[0]


def lexical_search(
    conn: psycopg.Connection,
    build_id: int,
    query: str,
    audiences: Collection[str],
    as_of: date,
    limit: int = CANDIDATES,
    kinds: Collection[str] = KINDS,
) -> list[_Candidate]:
    """Readable chunks of ``kinds`` that the query names by id or that share a word stem with it."""
    query = unicodedata.normalize("NFC", query)
    return _select(
        conn,
        LEXICAL,
        build_id,
        audiences,
        as_of,
        limit,
        kinds,
        words=build_tsquery(query),
        ids=ID.findall(query),
    )


def build_tsquery(text: str) -> str:
    """Input for ``to_tsquery('greek', …)`` that matches any word of ``text`` as a prefix.

    Stopwords are left out, and so are clause ids, which are matched whole. PostgreSQL stems each word,
    so a verb also finds the nouns that start with its stem.
    """
    words = WORD.findall(ID.sub(" ", unicodedata.normalize("NFC", text)))
    return " | ".join(dict.fromkeys(f"{w}:*" for w in words if _fold(w) not in STOPWORDS))


def _select(conn, sql, build_id, audiences, as_of, limit, kinds, **params) -> list[_Candidate]:
    params |= {"build": build_id, "audiences": list(audiences), "as_of": as_of, "limit": limit, "kinds": list(kinds)}
    with conn.cursor(row_factory=class_row(_Candidate)) as cursor:
        return cursor.execute(sql, params).fetchall()


def _fuse(*rankings: list[_Candidate]) -> list[_Candidate]:
    """Reciprocal rank fusion; equal scores keep the order in which the hits first appear."""
    hits: dict[int, _Candidate] = {}
    scores: dict[int, float] = {}
    for ranking in rankings:
        for rank, hit in enumerate(ranking, start=1):
            hits.setdefault(hit.chunk_id, hit)
            scores[hit.chunk_id] = scores.get(hit.chunk_id, 0.0) + 1 / (RRF_K + rank)
    ordered = sorted(scores, key=scores.__getitem__, reverse=True)
    return [replace(hits[i], score=scores[i]) for i in ordered]


def _rerank(reranker: Reranker, query: str, hits: list[_Candidate]) -> list[_Candidate]:
    if not hits:
        return []
    scores = reranker.score(query, [f"{h.heading_path}\n{h.body}" for h in hits])
    scored = [replace(h, score=float(s)) for h, s in zip(hits, scores, strict=True)]
    return sorted(scored, key=lambda h: h.score, reverse=True)


def _public(hit: _Candidate) -> Hit:
    return Hit(**{name: getattr(hit, name) for name in Hit.__dataclass_fields__})


def _fold(word: str) -> str:
    decomposed = unicodedata.normalize("NFD", word.casefold())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def _stopwords() -> frozenset[str]:
    text = Path(__file__).with_name("greek_stopwords.txt").read_text(encoding="utf-8")
    lines = (line for line in text.splitlines() if not line.startswith("#"))
    return frozenset(_fold(word) for line in lines for word in line.split())


STOPWORDS = _stopwords()
