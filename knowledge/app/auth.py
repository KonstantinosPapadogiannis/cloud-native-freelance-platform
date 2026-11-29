import hmac

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

HEADER = b"x-knowledge-key"


class ServiceKeyMiddleware:
    """Requires the service key on every /v1 path, whether or not a route matches it."""

    def __init__(self, app: ASGIApp, service_key: str) -> None:
        self.app = app
        self.expected = service_key.encode()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and self._protected(scope["path"]) and not self._authorised(scope):
            await JSONResponse({"detail": "unauthorized"}, status_code=401)(scope, receive, send)
            return
        await self.app(scope, receive, send)

    @staticmethod
    def _protected(path: str) -> bool:
        return path == "/v1" or path.startswith("/v1/")

    def _authorised(self, scope: Scope) -> bool:
        sent = dict(scope["headers"]).get(HEADER, b"")
        # Compared as bytes: compare_digest refuses non-ASCII strings.
        return bool(self.expected) and hmac.compare_digest(sent, self.expected)
