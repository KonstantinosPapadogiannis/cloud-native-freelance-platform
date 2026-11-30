"""Retrieval metrics, each checked against values worked out by hand."""

import pytest

from eval.metrics import abstention_rate, false_abstention_rate, leakage, recall_at_k

OUTCOMES = {
    "q1": "insufficient_evidence",
    "q2": "insufficient_evidence",
    "q3": "ok",
    "q4": "insufficient_evidence",
    "q5": "ok",
    "q6": "ok",
    "q7": "ok",
}


def test_recall_at_k_is_the_share_of_expected_ids_in_the_first_k_results():
    # A capability hit has no clause id; two chunks of one clause count once.
    results = ["REV-3.2", None, "REV-3.2", "H-SEC-2", "ACC-1.5", "TERMS-3.1"]
    expected = ["REV-3.2", "H-SEC-2", "TERMS-3.1"]

    assert recall_at_k(results, expected) == 2 / 3  # TERMS-3.1 is sixth
    assert recall_at_k(results, expected, k=6) == 1.0
    assert recall_at_k(results, expected, k=3) == 1 / 3


def test_recall_at_k_needs_expected_ids():
    with pytest.raises(ValueError):
        recall_at_k(["REV-3.2"], [])


def test_abstention_rate_is_the_share_of_unanswerable_questions_refused():
    assert abstention_rate(OUTCOMES, ["q1", "q2", "q3"]) == 2 / 3


def test_false_abstention_rate_is_the_share_of_answerable_questions_refused():
    assert false_abstention_rate(OUTCOMES, ["q4", "q5", "q6", "q7"]) == 1 / 4


@pytest.mark.parametrize("rate", [abstention_rate, false_abstention_rate])
def test_rates_reject_an_empty_set_and_a_question_without_an_outcome(rate):
    with pytest.raises(ValueError):
        rate(OUTCOMES, [])
    with pytest.raises(KeyError):
        rate(OUTCOMES, ["q1", "q99"])


def test_leakage_counts_results_the_role_may_not_read():
    results_audiences = [
        ["PUBLIC"],
        ["ADMIN"],  # hidden
        ["CLIENT", "FREELANCER"],  # shared chunk, readable through CLIENT
        ["SIGNED_IN"],
        ["FREELANCER"],  # hidden
    ]

    assert leakage(results_audiences, "CLIENT") == 2
    assert leakage(results_audiences, None) == 4  # anonymous reads PUBLIC only
