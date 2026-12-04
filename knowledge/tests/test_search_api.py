from datetime import date

import psycopg
import pytest
from fastapi.testclient import TestClient
from test_app import IMAGE, KEY, SCHEMA, wait_for
from test_retrieval import EMBEDDER, chunk, index
from testcontainers.core.container import DockerContainer

from app import builds
from app.config import Settings
from app.main import create_app
from app.search_api import SearchRequest

QUERY = "χρήστη"
START = date(2026, 12, 1)
CORPUS = [
    chunk("reviews/1", ["PUBLIC"], "Κάθε χρήστη βαθμολογεί μία φορά.", clause_id="REV-1.1", start=START),
    chunk("client-help", ["CLIENT"], "Ο πελάτης δημοσιεύει έργο ως χρήστη."),
    chunk("admin-help", ["ADMIN"], "Εγκρίνω χρήστη από τη λίστα."),
]


@pytest.fixture(scope="module")
def db_url():
    container = DockerContainer(IMAGE).with_env("POSTGRES_PASSWORD", "test").with_exposed_ports(5432)
    with container:
        url = (
            f"postgresql://postgres:test@{container.get_container_host_ip()}:"
            f"{container.get_exposed_port(5432)}/postgres"
        )
        wait_for(url)
        with psycopg.connect(url, autocommit=True) as conn:
            conn.execute(SCHEMA)
        yield url


@pytest.fixture
def active(db_url):
    with psycopg.connect(db_url, autocommit=True) as conn:
        builds.activate(conn, index(conn, CORPUS))
        yield
        conn.execute("DELETE FROM knowledge.active_build")
        conn.execute("DELETE FROM knowledge.build")


def search(db_url, key=KEY, embedders=lambda name: EMBEDDER, settings=None, **body):
    body = {"query": QUERY, "audiences": ["PUBLIC", "CLIENT"], "asOf": "2026-12-01"} | body
    app = create_app(Settings(db_url=db_url, service_key=KEY, **(settings or {})), embedders=embedders)
    return TestClient(app).post("/v1/search", json=body, headers={"X-Knowledge-Key": key})


def refs(response):
    return {r["ref"] for r in response.json()["results"]}


def test_returns_the_readable_sections(db_url, active):
    response = search(db_url)

    assert response.status_code == 200
    assert response.json()["outcome"] == "ok"
    assert response.json()["asOf"] == "2026-12-01"
    assert refs(response) == {"reviews/1", "client-help"}
    clause = next(r for r in response.json()["results"] if r["ref"] == "reviews/1")
    assert clause.keys() == {"kind", "ref", "clauseId", "title", "text", "url", "score"}
    assert clause["kind"] == "policy"
    assert clause["clauseId"] == "REV-1.1"
    assert clause["text"] == "Κάθε χρήστη βαθμολογεί μία φορά."


def test_a_version_is_found_only_from_the_day_it_applies(db_url, active):
    assert refs(search(db_url, asOf="2026-11-30")) == {"client-help"}


def test_the_threshold_comes_from_the_settings_of_the_app(db_url, active):
    # "άσχετο" names no clause, so only the similarity cut can refuse it.
    response = search(db_url, settings={"min_similarity": 2.0}, query="άσχετο")

    assert response.json()["outcome"] == "insufficient_evidence"


def test_the_app_asks_for_ten_documents_by_default():
    request = SearchRequest(query="x", audiences=["PUBLIC"], asOf="2026-12-01")

    assert request.k == 10


def test_k_limits_the_documents(db_url, active):
    assert len(search(db_url, k=1).json()["results"]) == 1


def test_nothing_readable_is_insufficient_evidence(db_url, active):
    response = search(db_url, audiences=["FREELANCER"])

    assert response.json() == {"outcome": "insufficient_evidence", "asOf": "2026-12-01", "results": []}


@pytest.mark.parametrize(
    "body",
    [
        {"query": ""},
        {"query": "   "},
        {"query": "α" * 501},
        {"audiences": []},
        {"audiences": ["EVERYONE"]},
        {"asOf": None},
        {"k": 0},
        {"k": 11},
    ],
)
def test_invalid_requests_are_refused(body):
    assert search("postgresql://nobody@127.0.0.1:1/none", **body).status_code == 422


def test_search_needs_the_service_key():
    assert search("postgresql://nobody@127.0.0.1:1/none", key="wrong").status_code == 401


def test_without_an_active_build_search_is_unavailable(db_url):
    assert search(db_url).status_code == 503


def test_without_the_database_search_is_unavailable():
    assert search("postgresql://nobody@127.0.0.1:1/none").status_code == 503


def test_a_model_the_image_lacks_makes_search_unavailable(db_url, active):
    def missing(name):
        raise LookupError(f"no model {name}")

    assert search(db_url, embedders=missing).status_code == 503
