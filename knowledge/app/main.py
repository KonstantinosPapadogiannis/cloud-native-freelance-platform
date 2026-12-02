import logging
import threading
from collections.abc import Callable
from pathlib import Path

import psycopg
from fastapi import FastAPI, HTTPException

from app.auth import ServiceKeyMiddleware
from app.config import Settings
from app.embedding import Embedder, load_embedder
from app.ingest import IngestRequest, IngestResult, ingest
from app.retrieval import search
from app.search_api import SearchAnswer, SearchRequest

CONNECT_TIMEOUT_SECONDS = 3

ACTIVE_BUILD = """
    SELECT b.id, b.model
    FROM knowledge.active_build a
    JOIN knowledge.build b ON b.id = a.build_id
"""

log = logging.getLogger(__name__)


def keep_one(models_dir: Path) -> Callable[[str], Embedder]:
    """Loads models on first use and holds only the last one: two would not fit in the memory limit."""
    lock = threading.Lock()
    loaded: Embedder | None = None

    def get(name: str) -> Embedder:
        nonlocal loaded
        with lock:
            if loaded is None or loaded.name != name:
                loaded = None  # released before the next one is read
                loaded = load_embedder(models_dir, name)
            return loaded

    return get


def create_app(settings: Settings | None = None, embedders: Callable[[str], Embedder] | None = None) -> FastAPI:
    settings = settings or Settings()
    embedders = embedders or keep_one(settings.models_dir)
    # Internal service: no interactive documentation and no published schema.
    app = FastAPI(title="ErgoHub knowledge service", docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(ServiceKeyMiddleware, service_key=settings.service_key.get_secret_value())

    @app.get("/health")
    def health() -> dict:
        return {"status": "ok"}

    @app.get("/ready")
    def ready() -> dict:
        try:
            with psycopg.connect(settings.db_url, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn:
                row = conn.execute(ACTIVE_BUILD).fetchone()
        except psycopg.Error as error:
            log.warning("database not ready: %s", error)
            raise HTTPException(status_code=503, detail="database unavailable") from None
        build_id, model = row if row else (None, None)
        return {"activeBuild": build_id, "model": model}

    @app.post("/v1/ingest")
    def ingest_corpus(request: IngestRequest) -> IngestResult:
        try:
            embedder = embedders(request.model)
        except LookupError as error:
            raise HTTPException(status_code=422, detail=str(error)) from None
        try:
            with psycopg.connect(settings.db_url, autocommit=True, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn:
                return ingest(conn, embedder, request)
        except ValueError as error:
            log.warning("ingestion refused: %s", error)
            raise HTTPException(status_code=422, detail=str(error)) from None
        except psycopg.OperationalError as error:
            log.warning("ingestion failed, database not available: %s", error)
            raise HTTPException(status_code=503, detail="database unavailable") from None

    @app.post("/v1/search")
    def search_corpus(request: SearchRequest) -> SearchAnswer:
        try:
            with psycopg.connect(settings.db_url, autocommit=True, connect_timeout=CONNECT_TIMEOUT_SECONDS) as conn:
                row = conn.execute(ACTIVE_BUILD).fetchone()
                if row is None:
                    raise LookupError("no active build")
                result = search(
                    conn,
                    embedders(row[1]),
                    None,
                    request.query,
                    set(request.audiences),
                    request.as_of,
                    request.k,
                    settings,
                )
        except (LookupError, ValueError, psycopg.Error) as error:
            # Nothing the caller sent causes these: the index, its model or the database is missing.
            log.warning("search not available: %s", error)
            raise HTTPException(status_code=503, detail="search unavailable") from None
        return SearchAnswer.of(result, request.as_of)

    return app
