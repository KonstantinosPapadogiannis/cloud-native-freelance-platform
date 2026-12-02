"""Index builds in schema ``knowledge``. A new build is filled beside the active one, which keeps serving
searches until a single transaction switches to the new one.

Every function expects an autocommit connection, so that each ``conn.transaction()`` really commits.
"""

from collections.abc import Iterator, Sequence
from contextlib import contextmanager

import numpy as np
import psycopg
from pgvector.psycopg import register_vector

from app.chunking import Chunk

LOCK = "SELECT pg_advisory_lock(hashtextextended('knowledge.ingest', 0))"
UNLOCK = "SELECT pg_advisory_unlock(hashtextextended('knowledge.ingest', 0))"

INSERT_CHUNK = """
    INSERT INTO knowledge.chunk (build_id, kind, ref, clause_id, heading_path, title, url, audiences,
                                 effective_from, effective_to, body, embedding)
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
    RETURNING id
"""

INSERT_QUESTION = """
    INSERT INTO knowledge.chunk_question (chunk_id, body, embedding) VALUES (%s, %s, %s)
"""


@contextmanager
def exclusive(conn: psycopg.Connection) -> Iterator[None]:
    """Lets one ingestion run at a time; the others wait."""
    conn.execute(LOCK)
    try:
        yield
    finally:
        # A broken connection has already lost the lock.
        if not conn.broken:
            conn.execute(UNLOCK)


def active_build(conn: psycopg.Connection) -> tuple[int, str] | None:
    """``(id, model)`` of the build that searches read."""
    return conn.execute(
        """
        SELECT b.id, b.model
        FROM knowledge.active_build a
        JOIN knowledge.build b ON b.id = a.build_id
        """
    ).fetchone()


def active_build_details(conn: psycopg.Connection) -> tuple[int, str, str, int] | None:
    """``(id, corpus_hash, model, chunks)`` of the active build; the chunk count costs a scan."""
    return conn.execute(
        """
        SELECT b.id, b.corpus_hash, b.model,
               (SELECT count(*) FROM knowledge.chunk c WHERE c.build_id = b.id)
        FROM knowledge.active_build a
        JOIN knowledge.build b ON b.id = a.build_id
        """
    ).fetchone()


def start_build(conn: psycopg.Connection, model: str, dimension: int, corpus_hash: str) -> int:
    row = conn.execute(
        "INSERT INTO knowledge.build (model, dimension, corpus_hash, status, created_at) "
        "VALUES (%s, %s, %s, 'building', now()) RETURNING id",
        (model, dimension, corpus_hash),
    ).fetchone()
    assert row is not None  # RETURNING always yields the inserted row
    return row[0]


def add_chunks(
    conn: psycopg.Connection,
    build_id: int,
    chunks: list[Chunk],
    vectors: np.ndarray,
    question_vectors: np.ndarray | Sequence[np.ndarray] = (),
) -> None:
    """Store ``chunks`` with their questions; ``question_vectors`` follow the order of the questions."""
    register_vector(conn)
    rows = [
        (
            build_id,
            c.kind,
            c.ref,
            c.clause_id,
            c.heading_path,
            c.title,
            c.url,
            c.audiences,
            c.effective_from,
            c.effective_to,
            c.body,
            vector,
        )
        for c, vector in zip(chunks, vectors, strict=True)
    ]
    with conn.transaction(), conn.cursor() as cursor:
        cursor.executemany(INSERT_CHUNK, rows, returning=True)
        ids = []
        while True:
            row = cursor.fetchone()
            assert row is not None  # each RETURNING result set holds the inserted row
            ids.append(row[0])
            if not cursor.nextset():
                break
        asked = [(i, q) for i, c in zip(ids, chunks, strict=True) for q in c.questions]
        cursor.executemany(
            INSERT_QUESTION, [(i, q, vector) for (i, q), vector in zip(asked, question_vectors, strict=True)]
        )


def activate(conn: psycopg.Connection, build_id: int) -> None:
    """Switch to ``build_id``. The build it replaces is kept; older retired ones are deleted."""
    with conn.transaction():
        row = conn.execute("SELECT build_id FROM knowledge.active_build FOR UPDATE").fetchone()
        previous = row[0] if row else None
        conn.execute("UPDATE knowledge.build SET status = 'retired' WHERE id = %s", (previous,))
        conn.execute(
            "UPDATE knowledge.build SET status = 'active', activated_at = now() WHERE id = %s",
            (build_id,),
        )
        conn.execute(
            "INSERT INTO knowledge.active_build (build_id) VALUES (%s) "
            "ON CONFLICT (singleton) DO UPDATE SET build_id = excluded.build_id",
            (build_id,),
        )
        conn.execute(
            "DELETE FROM knowledge.build WHERE status = 'retired' AND id IS DISTINCT FROM %s",
            (previous,),
        )


def mark_failed(conn: psycopg.Connection, build_id: int) -> None:
    with conn.transaction():
        conn.execute("DELETE FROM knowledge.chunk WHERE build_id = %s", (build_id,))
        conn.execute("UPDATE knowledge.build SET status = 'failed' WHERE id = %s", (build_id,))
