from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="KNOWLEDGE_")

    # libpq connection string; the password may also come from PGPASSWORD.
    db_url: str = ""
    # Shared with the backend. While it is empty every /v1 request is rejected.
    service_key: SecretStr = SecretStr("")
