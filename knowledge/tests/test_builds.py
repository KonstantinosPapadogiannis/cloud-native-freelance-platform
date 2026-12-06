import threading
from datetime import date

import numpy as np
import psycopg
import pytest
from fastapi.testclient import TestClient
from test_app import IMAGE, KEY, SCHEMA, wait_for
from testcontainers.core.container import DockerContainer

from app import builds as build_queries
from app.chunking import section_hash
from app.config import Settings
from app.embedding import FakeEmbedder
from app.ingest import IngestItem, IngestRequest, chunk_item, ingest
from app.main import create_app

HELP = """# Ασφάλεια λογαριασμού

## H-ACC-SEC-1 Αλλαγή κωδικού

Συμπλήρωσε τον τρέχοντα και τον νέο κωδικό.

## H-ACC-SEC-2 Passkeys

Πρόσθεσε passkey από τη συσκευή σου.
"""


@pytest.fixture(scope="module")
def database():
    """``(service url, admin url)``; the schema grants its rights to the service role as in production."""
    container = DockerContainer(IMAGE).with_env("POSTGRES_PASSWORD", "test").with_exposed_ports(5432)
    with container:
        address = f"{container.get_container_host_ip()}:{container.get_exposed_port(5432)}/postgres"
        admin = f"postgresql://postgres:test@{address}"
        wait_for(admin)
        with psycopg.connect(admin, autocommit=True) as conn:
            conn.execute("CREATE ROLE knowledge_service LOGIN PASSWORD 'service'")
            conn.execute(SCHEMA)
        yield f"postgresql://knowledge_service:service@{address}", admin


@pytest.fixture
def db_url(database):
    url, _ = database
    yield url
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute("DELETE FROM knowledge.active_build")
        conn.execute("DELETE FROM knowledge.build")


@pytest.fixture
def conn(db_url):
    with psycopg.connect(db_url, autocommit=True) as connection:
        yield connection


@pytest.fixture
def reader(db_url):
    with psycopg.connect(db_url, autocommit=True) as connection:
        yield connection


def help_item(**changes):
    item = {
        "kind": "help",
        "ref": "account-security",
        "title": "Ασφάλεια λογαριασμού",
        "url": "/help/account-security",
        "audiences": ["SIGNED_IN"],
        "effective_from": "2026-01-01",
        "effective_to": None,
        "body": HELP,
        "meta": {},
    }
    return item | changes


def payload(corpus_hash="hash-1", model="fake", items=None):
    return {
        "corpus_hash": corpus_hash,
        "model": model,
        "items": [help_item()] if items is None else items,
    }


def request(*args, **kwargs):
    return IngestRequest.model_validate(payload(*args, **kwargs))


def builds(conn):
    return conn.execute("SELECT id, status FROM knowledge.build ORDER BY id").fetchall()


def active(conn):
    """What a search reads: the chunks of the active build."""
    return conn.execute(
        "SELECT a.build_id, count(c.id) FROM knowledge.active_build a "
        "LEFT JOIN knowledge.chunk c ON c.build_id = a.build_id GROUP BY a.build_id"
    ).fetchall()


def chunk_count(conn, build_id):
    return conn.execute("SELECT count(*) FROM knowledge.chunk WHERE build_id = %s", (build_id,)).fetchone()[0]


class HookedEmbedder(FakeEmbedder):
    """Runs ``hook`` while the build is under way."""

    def __init__(self, hook, **kwargs):
        super().__init__(**kwargs)
        self.hook = hook

    def embed(self, texts, kind):
        self.hook()
        return super().embed(texts, kind)


def fail():
    raise RuntimeError("embedding failed")


def test_fake_embedder_is_deterministic_and_normalised():
    first = FakeEmbedder().embed(["α", "β"], "passage")

    assert first.shape == (2, 8)
    assert np.array_equal(first, FakeEmbedder().embed(["α", "β"], "passage"))
    assert not np.array_equal(first[0], first[1])
    assert np.linalg.norm(first, axis=1) == pytest.approx([1, 1])


def test_first_ingest_activates(conn):
    result = ingest(conn, FakeEmbedder(), request())

    assert (result.chunks, result.reused) == (2, False)
    assert active(conn) == [(result.build_id, 2)]
    [(model, dimension, corpus_hash, status, ordered)] = conn.execute(
        "SELECT model, dimension, corpus_hash, status, created_at <= activated_at FROM knowledge.build"
    ).fetchall()
    assert (model, dimension, status, ordered) == ("fake", 8, "active", True)
    assert corpus_hash.startswith("hash-1+")
    rows = conn.execute(
        "SELECT kind, ref, clause_id, heading_path, title, url, audiences, effective_from, "
        "effective_to, body, vector_dims(embedding) FROM knowledge.chunk ORDER BY id"
    ).fetchall()
    assert rows[0] == (
        "help",
        "account-security",
        "H-ACC-SEC-1",
        "Ασφάλεια λογαριασμού › Αλλαγή κωδικού",
        "Ασφάλεια λογαριασμού",
        "/help/account-security",
        ["SIGNED_IN"],
        date(2026, 1, 1),
        None,
        "Συμπλήρωσε τον τρέχοντα και τον νέο κωδικό.",
        8,
    )


def test_stored_vector_is_the_embedding_of_heading_path_and_body(conn):
    ingest(conn, FakeEmbedder(), request())

    heading, body, stored = conn.execute(
        "SELECT heading_path, body, embedding::real[] FROM knowledge.chunk ORDER BY id LIMIT 1"
    ).fetchone()
    expected = FakeEmbedder().embed([f"{heading}\n{body}"], "passage")[0]
    assert stored == pytest.approx(expected.tolist())


def test_policy_and_capability_items_are_chunked(conn):
    policy = help_item(
        kind="policy",
        ref="reviews/1",
        url="/policies/reviews",
        effective_to="2027-01-01",
        body="### REV-1.1 Ποιος αξιολογεί\n\nΌποιος συμμετείχε.",
    )
    capability = {
        "kind": "capability",
        "ref": "client.project.list",
        "title": "Τα projects μου",
        "url": "/help/capabilities",
        "audiences": ["CLIENT"],
        "meta": {"roles": ["CLIENT"], "steps": ["Άνοιξε τα projects", "Διάλεξε ένα"]},
    }

    ingest(conn, FakeEmbedder(), request(items=[policy, capability]))

    assert conn.execute(
        "SELECT kind, ref, clause_id, url, audiences, effective_to, body FROM knowledge.chunk ORDER BY id"
    ).fetchall() == [
        (
            "policy",
            "reviews/1",
            "REV-1.1",
            "/policies/reviews#REV-1.1",
            ["SIGNED_IN"],
            date(2027, 1, 1),
            "Όποιος συμμετείχε.",
        ),
        (
            "capability",
            "client.project.list",
            None,
            "/help/capabilities",
            ["CLIENT"],
            None,
            "Άνοιξε τα projects\nΔιάλεξε ένα",
        ),
    ]


def test_chunk_over_the_model_limit_is_split(conn):
    body = "## H-ACC-SEC-1 Κωδικός\n\nένα δύο τρία\n\nτέσσερα πέντε έξι"

    result = ingest(conn, FakeEmbedder(max_tokens=8), request(items=[help_item(body=body)]))

    assert result.chunks == 2


def test_same_hash_is_reused(conn):
    first = ingest(conn, FakeEmbedder(), request())

    second = ingest(conn, HookedEmbedder(fail), request())

    assert (second.build_id, second.chunks, second.reused) == (first.build_id, 2, True)
    assert builds(conn) == [(first.build_id, "active")]


def test_active_build_is_id_and_model_while_details_add_hash_and_chunks(conn):
    built = ingest(conn, FakeEmbedder(), request())

    assert build_queries.active_build(conn) == (built.build_id, "fake")
    build_id, corpus_hash, model, chunks = build_queries.active_build_details(conn)
    assert (build_id, model, chunks) == (built.build_id, "fake", 2)
    assert corpus_hash.startswith("hash-1+")


@pytest.mark.parametrize("changes", [{"corpus_hash": "hash-2"}, {"model": "other"}])
def test_changed_hash_or_model_builds_again(conn, changes):
    first = ingest(conn, FakeEmbedder(), request())

    second = ingest(conn, FakeEmbedder(name=changes.get("model", "fake")), request(**changes))

    assert not second.reused
    assert builds(conn) == [(first.build_id, "retired"), (second.build_id, "active")]


def test_same_embedder_version_is_reused(conn):
    first = ingest(conn, FakeEmbedder(version="b1"), request())

    second = ingest(conn, HookedEmbedder(fail, version="b1"), request())

    assert (second.build_id, second.chunks, second.reused) == (first.build_id, 2, True)
    assert builds(conn) == [(first.build_id, "active")]


def test_changed_embedder_version_builds_again_and_is_kept_in_the_key(conn):
    first = ingest(conn, FakeEmbedder(version="b0"), request())

    second = ingest(conn, FakeEmbedder(version="b1"), request())

    assert not second.reused
    assert builds(conn) == [(first.build_id, "retired"), (second.build_id, "active")]
    assert build_queries.active_build_details(conn)[1].startswith("hash-1+")
    assert build_queries.active_build_details(conn)[1].endswith("+b1")


def test_failed_rebuild_for_a_new_embedder_version_keeps_the_old_build_active(conn):
    old = ingest(conn, FakeEmbedder(version="b0"), request())

    with pytest.raises(RuntimeError, match="embedding failed"):
        ingest(conn, HookedEmbedder(fail, version="b1"), request())

    assert active(conn) == [(old.build_id, 2)]
    assert [status for _, status in builds(conn)] == ["active", "failed"]


def test_reader_sees_the_old_build_until_the_switch_to_a_new_embedder_version(conn, reader):
    old = ingest(conn, FakeEmbedder(version="b0"), request())
    seen = []
    embedder = HookedEmbedder(lambda: seen.append((active(reader), builds(reader))), version="b1")

    new = ingest(conn, embedder, request())

    assert seen == [([(old.build_id, 2)], [(old.build_id, "active"), (new.build_id, "building")])]
    assert active(reader) == [(new.build_id, 2)]
    assert builds(reader) == [(old.build_id, "retired"), (new.build_id, "active")]


def test_changed_embedded_text_builds_again(conn, monkeypatch):
    first = ingest(conn, FakeEmbedder(), request())
    monkeypatch.setattr("app.ingest.embed_text", lambda c: "context\n" + c.heading_path + "\n" + c.body)

    second = ingest(conn, FakeEmbedder(), request())

    assert not second.reused
    assert builds(conn) == [(first.build_id, "retired"), (second.build_id, "active")]


def test_reader_sees_old_build_until_switch(conn, reader):
    old = ingest(conn, FakeEmbedder(), request())
    seen = []
    embedder = HookedEmbedder(lambda: seen.append((active(reader), builds(reader))))

    new = ingest(conn, embedder, request("hash-2"))

    assert seen == [([(old.build_id, 2)], [(old.build_id, "active"), (new.build_id, "building")])]
    assert active(reader) == [(new.build_id, 2)]


def test_failure_keeps_active_build(conn):
    old = ingest(conn, FakeEmbedder(), request())

    with pytest.raises(RuntimeError, match="embedding failed"):
        ingest(conn, HookedEmbedder(fail), request("hash-2"))

    assert active(conn) == [(old.build_id, 2)]
    assert [status for _, status in builds(conn)] == ["active", "failed"]


def test_failed_switch_rolls_back_completely(conn, database):
    old = ingest(conn, FakeEmbedder(), request())
    with psycopg.connect(database[1], autocommit=True) as admin:
        admin.execute(
            "CREATE FUNCTION knowledge.refuse() RETURNS trigger LANGUAGE plpgsql "
            "AS $$ BEGIN RAISE EXCEPTION 'switch refused'; END $$"
        )
        admin.execute(
            "CREATE TRIGGER refuse BEFORE INSERT OR UPDATE ON knowledge.active_build "
            "FOR EACH ROW EXECUTE FUNCTION knowledge.refuse()"
        )
        try:
            with pytest.raises(psycopg.errors.RaiseException):
                ingest(conn, FakeEmbedder(), request("hash-2"))
        finally:
            admin.execute("DROP TRIGGER refuse ON knowledge.active_build")
            admin.execute("DROP FUNCTION knowledge.refuse")

    assert active(conn) == [(old.build_id, 2)]
    assert [status for _, status in builds(conn)] == ["active", "failed"]
    assert chunk_count(conn, builds(conn)[1][0]) == 0


@pytest.mark.parametrize(
    "item",
    [
        help_item(body="Κείμενο χωρίς ενότητα."),
        help_item(body="# Μόνο τίτλος"),
        help_item(effective_from=None),
        help_item(kind="capability", meta={"roles": ["CLIENT"]}),
    ],
)
def test_unusable_item_fails_the_build(conn, item):
    with pytest.raises(ValueError):
        ingest(conn, FakeEmbedder(), request(items=[item]))

    assert [status for _, status in builds(conn)] == ["failed"]
    assert active(conn) == []


def test_two_models_coexist_as_builds(conn):
    small = ingest(conn, FakeEmbedder(name="small"), request(model="small"))
    large = ingest(conn, FakeEmbedder(16, name="large"), request(model="large"))

    assert conn.execute(
        "SELECT b.model, b.dimension, b.status, min(vector_dims(c.embedding)), count(*) "
        "FROM knowledge.build b JOIN knowledge.chunk c ON c.build_id = b.id "
        "GROUP BY b.id ORDER BY b.id"
    ).fetchall() == [("small", 8, "retired", 8, 2), ("large", 16, "active", 16, 2)]
    assert active(conn) == [(large.build_id, 2)]

    third = ingest(conn, FakeEmbedder(name="small"), request("hash-2", model="small"))

    assert builds(conn) == [(large.build_id, "retired"), (third.build_id, "active")]
    assert chunk_count(conn, small.build_id) == 0


def test_concurrent_ingests_of_one_corpus_build_it_once(db_url):
    inside, release = threading.Event(), threading.Event()
    results = []

    def block():
        inside.set()
        assert release.wait(10)

    def run(embedder):
        with psycopg.connect(db_url, autocommit=True) as connection:
            results.append(ingest(connection, embedder, request()))

    first = threading.Thread(target=run, args=(HookedEmbedder(block),))
    second = threading.Thread(target=run, args=(FakeEmbedder(),))
    first.start()
    assert inside.wait(10)
    second.start()
    second.join(1)
    waited = second.is_alive()
    release.set()
    first.join(10)
    second.join(10)

    assert waited
    assert sorted(result.reused for result in results) == [False, True]
    assert len({result.build_id for result in results}) == 1


def test_ingest_needs_an_autocommit_connection(db_url):
    with psycopg.connect(db_url) as connection, pytest.raises(ValueError, match="autocommit"):
        ingest(connection, FakeEmbedder(), request())


def test_model_of_the_request_must_be_the_embedders(conn):
    with pytest.raises(ValueError, match="other"):
        ingest(conn, FakeEmbedder(), request(model="other"))

    assert builds(conn) == []


def embedders(name):
    if name != "fake":
        raise LookupError(f"unknown model {name}")
    return FakeEmbedder()


def post(db_url, body):
    app = create_app(Settings(db_url=db_url, service_key=KEY), embedders=embedders)
    return TestClient(app).post("/v1/ingest", headers={"X-Knowledge-Key": KEY}, json=body)


def test_endpoint_ingests_and_reports_reuse(db_url, conn):
    first = post(db_url, payload())
    second = post(db_url, payload())

    build_id = builds(conn)[0][0]
    assert (first.status_code, first.json()) == (200, {"build_id": build_id, "chunks": 2, "reused": False})
    assert second.json() == {"build_id": build_id, "chunks": 2, "reused": True}


@pytest.mark.parametrize(
    "body",
    [
        payload(items=[]),
        payload(corpus_hash=""),
        payload(items=[help_item(kind="manual")]),
        payload(model="unknown"),
        payload(items=[help_item(body="Κείμενο χωρίς ενότητα.")]),
    ],
)
def test_endpoint_rejects_unusable_requests_with_422(db_url, body):
    assert post(db_url, body).status_code == 422


def test_endpoint_is_503_when_the_database_does_not_answer():
    assert post("postgresql://nobody@127.0.0.1:1/none", payload()).status_code == 503


ASKED = ["πώς αλλάζω κωδικό", "ξέχασα τον κωδικό"]


def entries(body=HELP, clause="H-ACC-SEC-1"):
    """Questions of ``clause``, written from the first section of ``body``."""
    first = chunk_item(IngestItem(**help_item(body=body)))[0]
    return {clause: {"hash": section_hash(first), "questions": ASKED}}


def stored_questions(conn):
    return conn.execute(
        "SELECT c.clause_id, q.body, vector_dims(q.embedding) FROM knowledge.chunk_question q "
        "JOIN knowledge.chunk c ON c.id = q.chunk_id ORDER BY q.id"
    ).fetchall()


def test_questions_are_stored_with_every_part_of_their_section(conn):
    embedder = FakeEmbedder(max_tokens=8)
    body = "## H-ACC-SEC-1 Κωδικός\n\nένα δύο τρία\n\nτέσσερα πέντε έξι"

    ingest(conn, embedder, request(items=[help_item(body=body, questions=entries(body))]))

    assert stored_questions(conn) == [("H-ACC-SEC-1", q, embedder.dimension) for q in ASKED * 2]


def test_changed_questions_build_again(conn):
    first = ingest(conn, FakeEmbedder(), request())

    second = ingest(conn, FakeEmbedder(), request(items=[help_item(questions=entries())]))

    assert (second.reused, second.build_id != first.build_id) == (False, True)


def test_sections_whose_questions_are_stale_or_unknown_are_indexed_without_them(conn, caplog):
    stale = {"hash": "of an older text", "questions": ASKED}
    item = help_item(questions=entries() | {"H-ACC-SEC-2": stale, "H-ACC-SEC-99": stale})

    result = ingest(conn, FakeEmbedder(), request(items=[item]))

    assert result.chunks == 2
    assert {clause for clause, _, _ in stored_questions(conn)} == {"H-ACC-SEC-1"}
    warnings = [r.getMessage() for r in caplog.records if r.levelname == "WARNING"]
    assert warnings == [
        (
            "questions of 2 sections not used (stale or unknown): "
            "account-security H-ACC-SEC-2, account-security H-ACC-SEC-99"
        )
    ]
