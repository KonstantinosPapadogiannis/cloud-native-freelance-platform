"""Failure groups: every miss gets exactly one group, decided by the documented order."""

import json

import pytest

from eval.failure_groups import AMBIGUOUS, GROUPS, failure_groups, group_of

FILLER = ["X-1", "X-2", "X-3", "X-4", "X-5"]


def test_a_question_with_everything_in_the_top_five_has_no_group():
    assert group_of("dev-001", ["A-1", "A-2"], ["A-1", "X-1", "A-2"]) is None


@pytest.mark.parametrize(
    ("question_id", "expected", "results", "group"),
    [
        ("dev-072", ["TERMS-2.1"], FILLER, "ambiguous"),
        ("dev-100", ["TERMS-2.1", "MSG-2.2"], FILLER, "indirect_payment"),
        ("dev-011", ["H-CLI-PRJ-1", "LIST-3.1"], ["LIST-3.1", *FILLER], "own_help_article"),
        ("dev-030", ["PROJ-2.5", "PROJ-2.2"], ["PROJ-2.2", *FILLER], "sibling_clause"),
        ("dev-120", ["MSG-1.10"], FILLER, "nothing_found"),
    ],
)
def test_the_first_matching_rule_decides(question_id, expected, results, group):
    assert group_of(question_id, expected, results) == group


def test_a_payment_miss_beats_a_help_article_miss():
    assert group_of("dev-200", ["H-CLI-PRJ-6", "PROJ-6.1"], FILLER) == "indirect_payment"


def test_ambiguous_ids_are_real_dev_questions():
    from eval.golden import GOLDEN, load_golden

    dev = {q.id for q in load_golden(GOLDEN / "dev.jsonl")}

    assert AMBIGUOUS <= dev


def test_groups_are_disjoint_and_every_miss_has_one(tmp_path):
    from eval.golden import GOLDEN, load_golden

    dev = load_golden(GOLDEN / "dev.jsonl")
    # Every answerable question returns only filler: all of them miss.
    run = {"questions": [{"id": q.id, "results": FILLER} for q in dev]}
    rows = failure_groups(run)
    ids = [r["id"] for r in rows]

    assert len(ids) == len(set(ids)) == sum(not q.unanswerable for q in dev)
    assert {r["group"] for r in rows} <= set(GROUPS)
    json.dumps(rows)  # serialisable as data
