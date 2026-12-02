import re
import time
import tomllib
from pathlib import Path

import psycopg
import pytest
from fastapi.testclient import TestClient
from testcontainers.core.container import DockerContainer

from app.config import Settings
from app.main import create_app

ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "src/main/resources/db/migration"
SCHEMA = "".join(
    (MIGRATIONS / name).read_text(encoding="utf-8")
    for name in ("V18__knowledge_schema.sql", "V21__knowledge_questions.sql")
)
IMAGE = "pgvector/pgvector:0.8.7-pg15-bookworm@sha256:e0b617fffc06dd37323ee99873c7a8683f19f1dce34633670262b0113ce32638"
KEY = "test-service-key"


def wait_for(url, timeout=60):
    # TCP opens only after initialisation; the first start of the image serves the socket alone.
    deadline = time.monotonic() + timeout
    while True:
        try:
            psycopg.connect(url, connect_timeout=2).close()
            return
        except psycopg.OperationalError:
            if time.monotonic() > deadline:
                raise
            time.sleep(0.5)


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


def client(db_url="postgresql://nobody@127.0.0.1:1/none", service_key=KEY):
    return TestClient(create_app(Settings(db_url=db_url, service_key=service_key)))


def test_health():
    response = client().get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize("path", ["/v1", "/v1/search"])
def test_v1_without_key_is_401(path):
    assert client().get(path).status_code == 401


@pytest.mark.parametrize("sent", [b"wrong", b"", b"test-service-key-and-more", "κλειδί".encode()])
def test_v1_with_wrong_key_is_401(sent):
    assert client().post("/v1/search", headers={"X-Knowledge-Key": sent}).status_code == 401


def test_v1_with_the_key_passes_authentication():
    # The search route takes only POST, so a GET that gets through ends in 405.
    assert client().get("/v1/search", headers={"X-Knowledge-Key": KEY}).status_code == 405


def test_unset_service_key_rejects_every_v1_request():
    response = client(service_key="").get("/v1/search", headers={"X-Knowledge-Key": ""})

    assert response.status_code == 401


def test_settings_come_from_knowledge_environment(monkeypatch):
    monkeypatch.setenv("KNOWLEDGE_DB_URL", "postgresql://from-env/db")
    monkeypatch.setenv("KNOWLEDGE_SERVICE_KEY", "from-env")

    settings = Settings()

    assert settings.db_url == "postgresql://from-env/db"
    assert settings.service_key.get_secret_value() == "from-env"


def test_ready_reports_no_build(db_url):
    response = client(db_url).get("/ready")

    assert response.status_code == 200
    assert response.json() == {"activeBuild": None, "model": None}


def test_ready_reports_the_active_build(db_url):
    with psycopg.connect(db_url, autocommit=True) as conn:
        build_id = conn.execute(
            "INSERT INTO knowledge.build (model, dimension, corpus_hash, status) "
            "VALUES ('some-model', 8, 'hash', 'active') RETURNING id"
        ).fetchone()[0]
        conn.execute("INSERT INTO knowledge.active_build (build_id) VALUES (%s)", (build_id,))
        try:
            response = client(db_url).get("/ready")
        finally:
            conn.execute("DELETE FROM knowledge.active_build")
            conn.execute("DELETE FROM knowledge.build")

    assert response.status_code == 200
    assert response.json() == {"activeBuild": build_id, "model": "some-model"}


def test_ready_is_503_when_the_database_does_not_answer():
    assert client().get("/ready").status_code == 503


def test_models_lock_pins_every_model_to_a_commit():
    lock = tomllib.loads((ROOT / "knowledge/models.lock").read_text(encoding="utf-8"))

    assert lock
    for repo, entry in lock.items():
        assert re.fullmatch(r"[0-9a-f]{40}", entry["revision"]), repo
        assert "tokenizer.json" in entry["files"], repo
        assert any(name.endswith(".onnx") for name in entry["files"]), repo
