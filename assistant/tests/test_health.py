from fastapi.testclient import TestClient

from app.main import create_app
from app.settings import Settings


def make_settings(**overrides) -> Settings:
    base = dict(anthropic_api_key="sk-ant-test-secret", mcp_url="http://mcp.invalid/mcp")
    base.update(overrides)
    return Settings(**base)


def test_health_returns_ok():
    client = TestClient(create_app(make_settings()))
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_settings_hide_api_key():
    s = make_settings()
    assert "sk-ant-test-secret" not in repr(s)
    assert "sk-ant-test-secret" not in str(s)
    assert s.anthropic_api_key.get_secret_value() == "sk-ant-test-secret"


def test_limits_have_safe_defaults():
    s = make_settings()
    assert (s.max_steps, s.max_output_tokens) == (8, 2048)
    assert (s.rate_per_minute, s.daily_limit, s.pending_ttl_seconds) == (20, 200, 300)
