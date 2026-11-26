import pytest


@pytest.fixture(autouse=True)
def _assistant_env(monkeypatch):
    """Settings need the internal key; the developer's .env must not leak into tests."""
    monkeypatch.setenv("ASSISTANT_INTERNAL_KEY", "test-internal-key")
    monkeypatch.setenv("ERGOHUB_API_URL", "http://backend.test")
