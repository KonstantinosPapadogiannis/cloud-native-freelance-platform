"""Equivalent evidence: any-of per requirement, all-of across requirements, strict loader, side-by-side report."""

import json

import pytest

from eval.equivalence import (
    EQUIVALENCE,
    GROUPS,
    EquivalenceError,
    classify,
    corpus_sections,
    equivalence_report,
    equivalent_recall_at_k,
    load_equivalence,
    main,
)
from eval.golden import GOLDEN, load_golden
from eval.metrics import recall_at_k

FILLER = ["X-1", "X-2", "X-3", "X-4", "X-5"]


# --- metric -------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("results", "expected"),
    [
        (["A-1", "B-1", *FILLER], ["A-1", "B-1"]),
        (["A-1", *FILLER, "B-1"], ["A-1", "B-1"]),
        ([*FILLER, "A-1"], ["A-1", "B-1", "C-1"]),
        (FILLER, ["A-1"]),
    ],
)
def test_without_alternatives_the_equivalent_recall_is_the_existing_recall(results, expected):
    for k in (1, 3, 5, 10):
        assert equivalent_recall_at_k(results, expected, {}, k) == recall_at_k(results, expected, k)


def test_an_accepted_alternative_in_the_top_k_meets_its_requirement():
    accepted = {"A-1": {"A-9"}}

    assert equivalent_recall_at_k(["A-9", *FILLER], ["A-1"], accepted) == 1.0
    assert equivalent_recall_at_k(["A-9", *FILLER], ["A-1"], {}) == 0.0


def test_an_alternative_outside_the_top_k_does_not_count():
    assert equivalent_recall_at_k([*FILLER, "A-9"], ["A-1"], {"A-1": {"A-9"}}) == 0.0


def test_requirements_stay_all_of_and_an_alternative_serves_only_its_own_requirement():
    accepted = {"A-1": {"A-9"}}

    # A-9 meets A-1 only; B-1 is still missing.
    assert equivalent_recall_at_k(["A-9", *FILLER], ["A-1", "B-1"], accepted) == 0.5
    # A-9 does not stand in for B-1.
    assert equivalent_recall_at_k(["A-9", *FILLER], ["B-1"], accepted) == 0.0


def test_label_and_alternative_of_one_requirement_count_once():
    assert equivalent_recall_at_k(["A-1", "A-9", *FILLER], ["A-1", "B-1"], {"A-1": {"A-9"}}) == 0.5


def test_the_metric_needs_expected_ids():
    with pytest.raises(ValueError):
        equivalent_recall_at_k(["A-1"], [], {})


# --- groups -------------------------------------------------------------------------------------------------


def test_a_question_with_every_label_in_the_top_five_has_no_group():
    assert classify(["A-1", "B-1", *FILLER], ["A-1", "B-1"], {}) is None


def test_groups_split_wrong_retrieval_from_an_accepted_alternative_and_partial_coverage():
    accepted = {"A-1": {"A-9"}}

    assert classify(FILLER, ["A-1", "B-1"], accepted) == "wrong_retrieval"
    assert classify(["A-9", *FILLER], ["A-1"], accepted) == "accepted_alternative"
    assert classify(["A-9", "B-1", *FILLER], ["A-1", "B-1"], accepted) == "accepted_alternative"
    assert classify(["A-9", *FILLER], ["A-1", "B-1"], accepted) == "partial"  # alternative meets one of two
    assert classify(["B-1", *FILLER], ["A-1", "B-1"], accepted) == "partial"  # a label meets one of two
    assert classify(["A-9", "B-1", *FILLER], ["A-1", "B-1", "C-1"], accepted) == "partial"


def test_a_label_found_by_the_label_itself_and_the_rest_by_an_alternative_is_an_accepted_alternative():
    assert classify(["B-1", "A-9", *FILLER], ["A-1", "B-1"], {"A-1": {"A-9"}}) == "accepted_alternative"


def test_an_alternative_beyond_k_is_still_wrong_retrieval():
    assert classify([*FILLER, "A-9"], ["A-1"], {"A-1": {"A-9"}}) == "wrong_retrieval"


# --- loader -------------------------------------------------------------------------------------------------

SECTIONS = {
    "A-1": ({"PUBLIC"}, "Label text."),
    "B-1": ({"PUBLIC"}, "Second label."),
    "A-9": ({"PUBLIC"}, "Contact us at the address in the terms.\nWrite to the platform for data issues."),
    "C-9": ({"CLIENT"}, "Only clients read this."),
}


def question(number, role, expected, kind="answerable"):
    return {
        "id": f"dev-{number:03d}",
        "role": role,
        "question": f"Question {number}?",
        "expected": expected,
        "unanswerable": kind != "answerable",
        "kind": kind,
        "author": "builder",
    }


@pytest.fixture
def dev(tmp_path):
    path = tmp_path / "dev.jsonl"
    rows = [
        question(1, "ANONYMOUS", ["A-1", "B-1"]),
        question(2, "ANONYMOUS", ["B-1"]),
        question(3, "ANONYMOUS", [], kind="unanswerable"),
    ]
    path.write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    return path


def line(**changes):
    item = {
        "question": "dev-001",
        "label": "A-1",
        "chunk": "A-9",
        "claim": "how to reach the platform",
        "evidence": "Contact us at the address in the terms.",
        "sufficiency": "full",
        "justification": "The sentence names the contact path asked for.",
        "approved_by": "owner",
        "approved_on": "2026-12-07",
    }
    item.update(changes)
    return json.dumps(item)


def load(tmp_path, dev, *lines):
    path = tmp_path / "equivalence.jsonl"
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return load_equivalence(path, dev, SECTIONS)


def test_a_complete_alternative_is_accepted(tmp_path, dev):
    assert load(tmp_path, dev, line()) == {"dev-001": {"A-1": {"A-9"}}}


def test_evidence_may_differ_in_whitespace_only(tmp_path, dev):
    assert load(tmp_path, dev, line(evidence="Contact us at the\n address in the terms."))


def test_a_missing_or_empty_file_means_no_alternatives(tmp_path, dev):
    assert load_equivalence(tmp_path / "none.jsonl", dev, SECTIONS) == {}
    assert load(tmp_path, dev, "") == {}


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"sufficiency": "partial"}, "sufficiency"),
        ({"sufficiency": "topical"}, "sufficiency"),
        ({"evidence": "Contact us at some other address."}, "verbatim"),
        ({"question": "dev-999"}, "not a dev question"),
        ({"question": "dev-003"}, "unanswerable"),
        ({"label": "Q-1"}, "not an expected id"),
        ({"chunk": "A-1"}, "already a label"),
        ({"question": "dev-001", "chunk": "B-1", "evidence": "Second label."}, "already a label"),
        ({"chunk": "Z-0"}, "not a published section"),
        ({"chunk": "C-9", "evidence": "Only clients read this."}, "not readable"),
        ({"approved_on": "7-12-2026"}, "ISO date"),
        ({"justification": " "}, "every field"),
        ({"claim": ""}, "every field"),
    ],
)
def test_the_loader_refuses_what_the_rules_forbid(tmp_path, dev, changes, message):
    with pytest.raises(EquivalenceError, match=message):
        load(tmp_path, dev, line(**changes))


def test_the_loader_refuses_missing_extra_and_non_json_fields(tmp_path, dev):
    item = json.loads(line())
    del item["justification"]
    with pytest.raises(EquivalenceError, match="exactly the fields"):
        load(tmp_path, dev, json.dumps(item))
    with pytest.raises(EquivalenceError, match="exactly the fields"):
        load(tmp_path, dev, line(extra="x"))
    with pytest.raises(EquivalenceError, match="not JSON"):
        load(tmp_path, dev, "{nope")


def test_the_loader_refuses_a_duplicate_and_names_the_line(tmp_path, dev):
    with pytest.raises(EquivalenceError, match=r"equivalence.jsonl:2: A-9 is already accepted"):
        load(tmp_path, dev, line(), line())


def test_the_loader_serves_the_dev_split_only(tmp_path, dev):
    other = tmp_path / "test.jsonl"
    other.write_text(dev.read_text(encoding="utf-8"), encoding="utf-8")

    with pytest.raises(EquivalenceError, match="dev split only"):
        load_equivalence(tmp_path / "none.jsonl", other, SECTIONS)


def test_the_shipped_alternatives_are_valid_against_the_real_corpus():
    load_equivalence(EQUIVALENCE / "dev.jsonl")


def test_the_real_corpus_sections_cover_the_ids_the_owner_named():
    sections = corpus_sections()

    assert {"TERMS-1.1", "PRIV-1.1", "H-CLI-PRJ-6", "PROJ-6.1"} <= set(sections)
    assert "{{CONTACT_EMAIL}}" in sections["PRIV-1.1"][1] or "@" in sections["PRIV-1.1"][1]


# --- report -------------------------------------------------------------------------------------------------


def synthetic_run(dev_path, results_for):
    return {"questions": [{"id": q.id, "results": results_for(q)} for q in load_golden(dev_path)]}


def test_without_alternatives_the_report_repeats_the_existing_metrics_on_the_real_dev_split():
    dev = GOLDEN / "dev.jsonl"
    # Deterministic mix: question i finds its first i % 3 labels, then filler.
    run = synthetic_run(dev, lambda q: [*q.expected[: int(q.id[-3:]) % 3], *FILLER])

    report = equivalence_report(run, {}, dev)

    assert report["equivalent"] == report["existing"]
    assert report["groups"]["accepted_alternative"] == 0
    assert sum(report["groups"].values()) == len(report["rows"])
    assert set(report["groups"]) == set(GROUPS)
    answerable = [q for q in load_golden(dev) if not q.unanswerable]
    assert report["questions"] == len(answerable)
    expected_recall = sum(
        recall_at_k(run["questions"][i]["results"], q.expected)
        for i, q in enumerate(load_golden(dev))
        if not q.unanswerable
    )
    assert report["existing"]["recall"] == pytest.approx(expected_recall / len(answerable))


def test_an_accepted_alternative_lifts_only_the_equivalent_metrics_and_moves_the_question_between_groups(tmp_path, dev):
    run = {
        "questions": [
            {"id": "dev-001", "results": ["A-9", *FILLER]},  # A-1 missed, alternative found, B-1 missed
            {"id": "dev-002", "results": FILLER},
            {"id": "dev-003", "results": FILLER},
        ]
    }

    before = equivalence_report(run, {}, dev)
    after = equivalence_report(run, {"dev-001": {"A-1": {"A-9"}}}, dev)

    assert after["existing"] == before["existing"]
    assert after["equivalent"]["recall"] > before["equivalent"]["recall"]
    assert (before["groups"]["wrong_retrieval"], before["groups"]["partial"]) == (2, 0)
    assert (after["groups"]["wrong_retrieval"], after["groups"]["partial"]) == (1, 1)
    row = next(r for r in after["rows"] if r["id"] == "dev-001")
    assert row["credited"] == {"A-1": {"chunk": "A-9", "rank": 1}}
    assert row["missed"] == {"A-1": None, "B-1": None}


def test_the_command_prints_both_metrics_side_by_side(tmp_path, dev, monkeypatch, capsys):
    run = tmp_path / "run.json"
    run.write_text(
        json.dumps({"questions": [{"id": q.id, "results": FILLER} for q in load_golden(dev)]}), encoding="utf-8"
    )
    alternatives = tmp_path / "alternatives.jsonl"
    alternatives.write_text("", encoding="utf-8")
    monkeypatch.setattr(
        "sys.argv", ["eval.equivalence", str(run), "--equivalence", str(alternatives), "--dev", str(dev)]
    )

    main()

    out = capsys.readouterr().out
    assert "existing" in out and "equivalent" in out
    assert "wrong_retrieval: 2" in out
