"""Reads the verdicts of the answering model and scores them against the golden questions."""

import json
from collections.abc import Mapping, Sequence

from eval.golden import Question
from eval.metrics import ABSTAINED, abstention_rate, false_abstention_rate


def parse_verdict(reply: str) -> dict:
    """``{answered, cited_ids, text}`` of a model reply; ``ValueError`` names what is wrong with it."""
    start, end = reply.find("{"), reply.rfind("}")
    if start < 0 or end < start:
        raise ValueError("no JSON object")
    found = json.loads(reply[start : end + 1])
    answered, cited, text = found.get("answered"), found.get("cited_ids"), found.get("text")
    if not isinstance(answered, bool) or not isinstance(text, str):
        raise ValueError("answered must be a boolean and text a string")
    if not isinstance(cited, list) or not all(isinstance(i, str) for i in cited):
        raise ValueError("cited_ids must be a list of strings")
    return {"answered": answered, "cited_ids": cited, "text": text}


def apply_floor(verdict: Mapping, floor: float) -> dict:
    """The verdict had retrieval refused evidence below ``floor``.

    An ``evidence`` of ``None`` is a clause the question names by its id, which passes any floor.
    """
    evidence = verdict["evidence"]
    if evidence is not None and evidence < floor:
        return {**verdict, "answered": False, "cited_ids": []}
    return dict(verdict)


def score(verdicts: Mapping[str, Mapping], golden: Sequence[Question]) -> dict:
    """The answer-level measures over ``golden``.

    Citation validity is the share of cited ids that were returned for their question. Citation
    correctness is the share of answered answerable questions that cite at least one expected id.
    """
    outcomes = {q.id: "ok" if verdicts[q.id]["answered"] else ABSTAINED for q in golden}
    answerable = [q for q in golden if not q.unanswerable]
    cited = [(i, verdicts[q.id]["returned_ids"]) for q in golden for i in verdicts[q.id]["cited_ids"]]
    answered = [q for q in answerable if verdicts[q.id]["answered"]]
    correct = [q for q in answered if set(q.expected) & set(verdicts[q.id]["cited_ids"])]
    return {
        "abstention": abstention_rate(outcomes, [q.id for q in golden if q.unanswerable]),
        "false_abstention": false_abstention_rate(outcomes, [q.id for q in answerable]),
        "citation_validity": sum(i in returned for i, returned in cited) / len(cited) if cited else 1.0,
        "citation_correctness": len(correct) / len(answered) if answered else 0.0,
        "uncited_answers": sum(
            verdicts[q.id]["answered"] and not verdicts[q.id]["cited_ids"] for q in golden
        ),
    }
