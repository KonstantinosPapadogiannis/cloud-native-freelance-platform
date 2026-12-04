"""The request and answer of ``POST /v1/search``.

The caller, the backend, decides which audiences the end user may read; this service only filters by them.
"""

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.retrieval import Hit, SearchResult

MAX_QUERY = 500
MAX_RESULTS = 10
# Measured in the phase 2 gates: k=10 halves false abstention against k=5 for ~25 % more prompt tokens.
DEFAULT_K = 10

Audience = Literal["PUBLIC", "SIGNED_IN", "CLIENT", "FREELANCER", "ADMIN"]


class SearchRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_QUERY)]
    audiences: list[Audience] = Field(min_length=1)
    as_of: date = Field(alias="asOf")
    k: int = Field(default=DEFAULT_K, ge=1, le=MAX_RESULTS)


class Found(BaseModel):
    kind: str
    ref: str
    clauseId: str | None
    title: str
    url: str
    text: str
    score: float

    @classmethod
    def of(cls, hit: Hit) -> "Found":
        return cls(
            kind=hit.kind,
            ref=hit.ref,
            clauseId=hit.clause_id,
            title=hit.title,
            url=hit.url,
            text=hit.body,
            score=hit.score,
        )


class SearchAnswer(BaseModel):
    outcome: Literal["ok", "insufficient_evidence"]
    asOf: date
    results: list[Found]

    @classmethod
    def of(cls, result: SearchResult, as_of: date) -> "SearchAnswer":
        return cls(outcome=result.outcome, asOf=as_of, results=[Found.of(h) for h in result.items])
