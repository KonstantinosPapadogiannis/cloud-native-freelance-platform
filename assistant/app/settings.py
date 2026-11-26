"""Runtime settings, read from the environment (never from the repo)."""
from __future__ import annotations

from typing import Literal

from pydantic import AliasChoices, Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # "api" (default) calls the Anthropic API with a key. "claude-cli" is for a developer machine only:
    # it runs the Claude Code CLI with the developer's own login, read-only, no key needed.
    brain: Literal["api", "claude-cli"] = "api"
    anthropic_api_key: SecretStr | None = None
    claude_bin: str = "claude"
    cli_model: str = "sonnet"
    cli_timeout_seconds: int = 180
    cli_idle_seconds: int = 600  # a live CLI process is killed after this long without a question
    cli_max_sessions: int = 8
    cli_max_sessions_per_user: int = 2  # one user cannot take every slot
    cli_max_turns: int = 10  # a process is replaced after this many questions, so its context stays short
    mcp_url: str
    # The backend that stores conversations and confirm actions; the key lets only this service write them.
    backend_url: str = Field("http://localhost:8088", validation_alias=AliasChoices("ERGOHUB_API_URL", "backend_url"))
    assistant_internal_key: SecretStr
    model: str = "claude-sonnet-5-5"
    max_steps: int = 8
    max_output_tokens: int = 2048
    rate_per_minute: int = 20
    daily_limit: int = 200

    @model_validator(mode="after")
    def _key_needed_for_api(self) -> "Settings":
        if self.brain == "api" and self.anthropic_api_key is None:
            raise ValueError("ANTHROPIC_API_KEY is required when BRAIN is 'api'")
        return self
