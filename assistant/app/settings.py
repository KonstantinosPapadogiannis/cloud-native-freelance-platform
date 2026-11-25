"""Runtime settings, read from the environment (never from the repo)."""
from __future__ import annotations

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    anthropic_api_key: SecretStr
    mcp_url: str
    model: str = "claude-sonnet-5-5"
    max_steps: int = 8
    max_output_tokens: int = 2048
    rate_per_minute: int = 20
    daily_limit: int = 200
    pending_ttl_seconds: int = 300
