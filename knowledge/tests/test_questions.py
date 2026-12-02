"""The search questions of each section: their file, the mechanical checks and the generator."""

import json

import pytest

from app.chunking import section_hash
from corpus.catalogue import REPO
from eval import questions
from eval.compare_models import corpus_items

FIVE = ["Πώς γράφομαι;", "Τι ρόλο διαλέγω;", "Θέλω λογαριασμό", "Μπορώ να γίνω διαχειριστής;", "Πού κάνω εγγραφή;"]


def terms():
    return [item for item in corpus_items(REPO / "docs") if item.ref == "accounts/1"]


def test_sections_are_the_clauses_of_policy_and_help_only():
    items = corpus_items(REPO / "docs")

    found = {(item.kind, clause) for item, sections in questions.documents(items) for clause in sections}

    assert ("policy", "ACC-1.1") in found
    assert {kind for kind, _ in found} == {"policy", "help"}


def current(items):
    """A stored file that answers every section of ``items``."""
    return {
        item.ref: {c: {"hash": section_hash(s), "questions": FIVE} for c, s in sections.items()}
        for item, sections in questions.documents(items)
    }


def test_attach_sends_the_stored_entries_for_the_service_to_check():
    entry = {"hash": "of an older text", "questions": FIVE}

    attached = questions.attach(terms(), {"accounts/1": {"ACC-1.2": entry}})

    assert attached[0].model_dump()["questions"] == {"ACC-1.2": entry}


def test_a_complete_answer_is_accepted():
    answer = "```json\n" + json.dumps({"ACC-1.1": FIVE}, ensure_ascii=False) + "\n```"

    assert questions.parse(answer, ["ACC-1.1"]) == {"ACC-1.1": FIVE}


@pytest.mark.parametrize(
    "answer",
    [
        {},
        {"ACC-1.1": FIVE[:4]},
        {"ACC-1.1": FIVE[:4] + [FIVE[0].upper()]},
        {"ACC-1.1": FIVE[:4] + ["How do I sign up?"]},
        {"ACC-1.1": FIVE[:4] + ["Τι λέει ο ACC-1.1;"]},
        {"ACC-1.1": FIVE, "ACC-9.9": FIVE},
    ],
)
def test_an_answer_that_fails_a_check_is_refused(answer):
    with pytest.raises(ValueError):
        questions.parse(json.dumps(answer, ensure_ascii=False), ["ACC-1.1"])


def test_generate_asks_once_per_document_and_repeats_a_refused_answer(tmp_path):
    items = terms()
    clauses = list(next(questions.documents(items))[1])
    good = json.dumps({clause: FIVE for clause in clauses}, ensure_ascii=False)
    answers, prompts = iter(["not json", good]), []

    def ask(prompt):
        prompts.append(prompt)
        return next(answers)

    out = tmp_path / "questions.json"
    questions.generate(items, ask, out)
    # A second run finds every section answered and asks nothing.
    questions.generate(items, ask, out)

    assert len(prompts) == 2
    assert "ACC-1.1" in prompts[0] and "PUBLIC" in prompts[0]
    assert json.loads(out.read_text(encoding="utf-8")) == current(items)


def test_generate_drops_entries_of_removed_sections_and_documents(tmp_path):
    items = terms()
    stored = current(items)
    old = {"hash": "gone", "questions": FIVE}
    out = tmp_path / "questions.json"
    out.write_text(
        json.dumps({"accounts/1": stored["accounts/1"] | {"ACC-9.9": old}, "removed/1": {"X-1.1": old}}),
        encoding="utf-8",
    )

    questions.generate(items, lambda prompt: pytest.fail("nothing to ask"), out)

    assert json.loads(out.read_text(encoding="utf-8")) == stored


def test_a_current_file_has_no_drift():
    assert questions.drift(terms(), current(terms())) == []


@pytest.mark.parametrize(
    "change, problem",
    [
        (lambda doc: doc.pop("ACC-1.1"), "accounts/1 ACC-1.1: no questions"),
        (lambda doc: doc["ACC-1.1"].update(hash="old"), "accounts/1 ACC-1.1: the text has changed"),
        (lambda doc: doc["ACC-1.1"].update(questions=FIVE[:4]), "accounts/1 ACC-1.1: not 5 different questions"),
        (lambda doc: doc.update({"ACC-9.9": doc["ACC-1.1"]}), "accounts/1 ACC-9.9: no such section"),
    ],
)
def test_drift_names_the_section_and_what_is_wrong(change, problem):
    stored = current(terms())
    change(stored["accounts/1"])

    assert questions.drift(terms(), stored) == [problem]


def test_drift_names_the_sections_of_a_removed_document():
    stored = current(terms()) | {"removed/1": {"X-1.1": {"hash": "gone", "questions": FIVE}}}

    assert questions.drift(terms(), stored) == ["removed/1 X-1.1: no such section"]


def test_the_committed_questions_match_the_corpus():
    """The CI drift check (spec A15); it calls no model."""
    path = REPO / "docs" / "knowledge" / "questions.json"
    assert path.is_file(), f"{path} is missing"

    problems = questions.drift(corpus_items(REPO / "docs"), json.loads(path.read_text(encoding="utf-8")))

    assert not problems, (
        "\n".join(problems)
        + "\nRegenerate with, in knowledge/: python -m eval.questions --out ../docs/knowledge/questions.json"
    )
