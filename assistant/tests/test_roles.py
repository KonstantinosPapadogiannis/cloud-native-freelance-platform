import pytest

from app.prompts import parse_role


@pytest.mark.parametrize(
    ("value", "role"),
    [("CLIENT", "CLIENT"), ("ROLE_FREELANCER", "FREELANCER"), ("admin", "ADMIN"), ("ROLE_admin", "ADMIN")],
)
def test_known_roles_are_read_whatever_their_spelling(value, role):
    assert parse_role(value) == role


@pytest.mark.parametrize("value", ["", "ROLE_", "ROLE_ROOT", "client ", "ADMINISTRATOR"])
def test_anything_else_is_not_a_role(value):
    assert parse_role(value) is None
