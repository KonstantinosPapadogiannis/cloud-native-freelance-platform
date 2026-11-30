"""The search questions of each section: their file, the mechanical checks and the generator."""

import json

import pytest

from corpus.catalogue import REPO
from eval import questions
from eval.compare_models import corpus_items

FIVE = ["Πώς γράφομαι;", "Τι ρόλο διαλέγω;", "Θέλω λογαριασμό", "Μπορώ να γίνω διαχειριστής;",
        "Πού κάνω εγγραφή;"]


def terms():
    return [item for item in corpus_items(REPO / "docs") if item.ref == "accounts/1"]


def test_sections_are_the_clauses_of_policy_and_help_only():
    items = corpus_items(REPO / "docs")

    found = {(item.kind, clause) for item, sections in questions.documents(items)
             for clause in sections}

    assert ("policy", "ACC-1.1") in found
    assert {kind for kind, _ in found} == {"policy", "help"}


def test_attach_keeps_only_questions_of_the_current_text():
    items = terms()
    sections = next(questions.documents(items))[1]
    stored = {"accounts/1": {
        "ACC-1.1": {"hash": sections["ACC-1.1"].hash, "questions": FIVE},
        "ACC-1.2": {"hash": "of an older text", "questions": FIVE},
    }}

    attached = questions.attach(items, stored)

    assert attached[0].questions == {"ACC-1.1": FIVE}


def test_a_complete_answer_is_accepted():
    answer = "```json\n" + json.dumps({"ACC-1.1": FIVE}, ensure_ascii=False) + "\n```"

    assert questions.parse(answer, ["ACC-1.1"]) == {"ACC-1.1": FIVE}


@pytest.mark.parametrize("answer", [
    {},
    {"ACC-1.1": FIVE[:4]},
    {"ACC-1.1": FIVE[:4] + [FIVE[0].upper()]},
    {"ACC-1.1": FIVE[:4] + ["How do I sign up?"]},
    {"ACC-1.1": FIVE[:4] + ["Τι λέει ο ACC-1.1;"]},
    {"ACC-1.1": FIVE, "ACC-9.9": FIVE},
])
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
    assert questions.attach(items, json.loads(out.read_text(encoding="utf-8")))[0].questions == {
        clause: FIVE for clause in clauses}
