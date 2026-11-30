from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="KNOWLEDGE_")

    # libpq connection string; the password may also come from PGPASSWORD.
    db_url: str = ""
    # Shared with the backend. While it is empty every /v1 request is rejected.
    service_key: SecretStr = SecretStr("")
    # Baked into the image: one directory per key of models.lock.
    models_dir: Path = Path("/models")
    # Search answers insufficient_evidence below these; unset means no cut. The first applies without a
    # reranker (cosine similarity), the second with one (its own scale).
    min_similarity: float | None = None
    min_rerank_score: float | None = None
