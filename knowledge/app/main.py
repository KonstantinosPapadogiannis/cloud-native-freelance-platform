import logging

import psycopg
from fastapi import FastAPI, HTTPException

from app.auth import ServiceKeyMiddleware
from app.config import Settings

CONNECT_TIMEOUT_SECONDS = 3

ACTIVE_BUILD = """
    SELECT b.id, b.model
    FROM knowledge.active_build a
    JOIN knowledge.build b ON b.id = a.build_id
"""

log = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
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

    return app
