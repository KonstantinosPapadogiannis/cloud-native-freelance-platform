"""Retrieval metrics over the golden question set."""

from collections.abc import Collection, Iterable, Mapping, Sequence

from corpus.catalogue import visible_audiences

ABSTAINED = "insufficient_evidence"


def recall_at_k(results: Sequence[str | None], expected: Collection[str], k: int = 5) -> float:
    """Share of the expected ids among the first ``k`` results of one question.

    ``results`` holds the clause id of each hit in rank order, ``None`` for a hit without one.
    """
    wanted = set(expected)
    if not wanted:
        raise ValueError("recall needs at least one expected id")
    return len(wanted.intersection(results[:k])) / len(wanted)


def abstention_rate(outcomes: Mapping[str, str], unanswerable: Collection[str]) -> float:
    """Share of the unanswerable question ids that retrieval refused; higher is better."""
    return _refused(outcomes, unanswerable)


def false_abstention_rate(outcomes: Mapping[str, str], answerable: Collection[str]) -> float:
    """Share of the answerable question ids that retrieval refused; lower is better."""
    return _refused(outcomes, answerable)


def leakage(results_audiences: Iterable[Collection[str]], role: str | None) -> int:
    """Count the results the role may not read; ``None`` is an anonymous visitor.

    A result is readable when it shares an audience with the role, as in the database filter.
    """
    visible = visible_audiences(role)
    return sum(visible.isdisjoint(audiences) for audiences in results_audiences)


def _refused(outcomes: Mapping[str, str], ids: Collection[str]) -> float:
    if not ids:
        raise ValueError("a rate needs at least one question")
    return sum(outcomes[i] == ABSTAINED for i in ids) / len(ids)
