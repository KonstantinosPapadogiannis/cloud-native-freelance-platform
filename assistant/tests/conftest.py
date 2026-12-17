import pytest

from app.settings import Settings


@pytest.fixture(autouse=True)
def _assistant_env(monkeypatch):
    """Settings need the internal key; the developer's .env must not leak into tests."""
    monkeypatch.setitem(Settings.model_config, "env_file", None)
    monkeypatch.setenv("ASSISTANT_INTERNAL_KEY", "test-internal-key")
    monkeypatch.setenv("ERGOHUB_API_URL", "http://backend.test")
