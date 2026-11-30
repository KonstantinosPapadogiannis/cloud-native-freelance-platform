"""The golden question set: its format, its ids against the corpus and the frozen test split."""

import json
from collections import Counter

import pytest

from corpus.catalogue import visible_audiences
from eval.golden import (
    GOLDEN,
    SPLITS,
    GoldenError,
    corpus_audiences,
    frozen_hash,
    load_golden,
    split_hash,
)


def questions():
    return [q for split in SPLITS for q in load_golden(GOLDEN / f"{split}.jsonl")]


def line(**overrides) -> dict:
    data = {
        "id": "dev-001",
        "role": "CLIENT",
        "question": "Μπορώ να σβήσω μια αξιολόγηση;",
        "expected": ["REV-1.5"],
        "unanswerable": False,
        "kind": "answerable",
        "author": "builder",
    }
    data.update(overrides)
    return data


def write(path, *lines: dict):
    path.write_text(
        "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in lines), encoding="utf-8"
    )
    return path


def test_loads_a_valid_line(tmp_path):
    [question] = load_golden(write(tmp_path / "dev.jsonl", line()))

    assert question.id == "dev-001"
    assert question.expected == ["REV-1.5"]
    assert not question.unanswerable


@pytest.mark.parametrize(
    "overrides",
    [
        {"role": "GUEST"},
        {"kind": "other"},
        {"author": "someone"},
        {"question": "  "},
        {"expected": []},
        {"expected": ["REV-1.5", "REV-1.5"]},
        {"unanswerable": True},
        {"kind": "unanswerable", "expected": []},
        {"kind": "unanswerable", "unanswerable": True},
        {"kind": "cross_role", "expected": []},
        {"unanswerable": "false"},
        {"note": "extra field"},
    ],
)
def test_rejects_an_inconsistent_line(tmp_path, overrides):
    with pytest.raises(GoldenError):
        load_golden(write(tmp_path / "dev.jsonl", line(**overrides)))


def test_rejects_a_duplicate_id(tmp_path):
    path = write(tmp_path / "dev.jsonl", line(), line(question="Άλλη ερώτηση;"))

    with pytest.raises(GoldenError):
        load_golden(path)


def test_ids_and_questions_are_unique_across_splits():
    # A test question repeated in dev would leak the test split into tuning.
    every = questions()

    assert len({q.id for q in every}) == len(every)
    assert len({q.question.casefold() for q in every}) == len(every)


def test_expected_ids_exist_in_corpus():
    corpus = corpus_audiences()
    missing = [(q.id, ref) for q in questions() for ref in q.expected if ref not in corpus]

    assert missing == []


def test_expected_ids_visible_to_role():
    corpus = corpus_audiences()
    hidden = [
        (q.id, q.role, ref)
        for q in questions()
        for ref in q.expected
        if not corpus.get(ref, set()) & visible_audiences(q.role)
    ]

    assert hidden == []


def test_test_set_is_frozen():
    assert split_hash(GOLDEN / "test.jsonl") == frozen_hash(GOLDEN / "test.sha256")


def test_minimum_mix():
    every = questions()
    roles = Counter(q.role for q in every)
    kinds = Counter(q.kind for q in every)

    assert len(every) >= 120
    assert min(roles[r] for r in ("CLIENT", "FREELANCER", "ADMIN")) >= 25
    assert roles["ANONYMOUS"] >= 10
    assert kinds["unanswerable"] >= 20
    assert kinds["cross_role"] >= 15
    assert sum(q.author == "owner" for q in every) >= 20
