"""Reads the caller's identity from the JWT payload.

The signing secret is not available here: the shape and expiry are checked only to
reject obviously dead tokens early and to key limits. The backend (through the MCP)
stays the authority and verifies the signature on every tool call.
"""

from __future__ import annotations

import base64
import json
import time
from dataclasses import dataclass

from app.prompts import Role

_ROLES = ("ADMIN", "CLIENT", "FREELANCER")


class Unauthenticated(Exception):
    pass


@dataclass(frozen=True)
class Caller:
    user: str
    role: Role


def bearer_token(authorization: str | None) -> str:
    if not authorization:
        raise Unauthenticated("missing token")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise Unauthenticated("malformed header")
    return token.strip()


def caller_from_jwt(token: str, now: float | None = None) -> Caller:
    parts = token.split(".")
    if len(parts) != 3:
        raise Unauthenticated("malformed token")
    try:
        payload = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
    except (ValueError, UnicodeDecodeError):
        raise Unauthenticated("malformed token") from None
    if not isinstance(payload, dict):
        raise Unauthenticated("malformed token")
    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or exp <= (time.time() if now is None else now):
        raise Unauthenticated("expired token")
    user, role = payload.get("sub"), payload.get("role")
    if not isinstance(user, str) or not user or not isinstance(role, str):
        raise Unauthenticated("missing claims")
    role = role.removeprefix("ROLE_").upper()
    if role not in _ROLES:
        raise Unauthenticated("unknown role")
    return Caller(user, role)  # type: ignore[arg-type]
