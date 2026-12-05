from __future__ import annotations

import re
from datetime import date
from pathlib import Path

import pytest

from app.language import GLOSSARY, language_check
from app.prompts import system_prompt

QUESTION = "πώς ορίζω passkey;"
EL_TS = Path(__file__).resolve().parents[2] / "frontend" / "src" / "i18n" / "el.ts"


def kinds(answer: str, question: str = QUESTION) -> set[str]:
    return {issue.kind for issue in language_check(answer, question)}


def test_clean_greek_answer_passes():
    assert language_check("Πάτησε «Προσθήκη passkey» στην Ασφάλεια.", QUESTION) == []


def test_allowed_terms_pass_in_plural_and_in_lists():
    answer = "Οι freelancers συνδέονται με Google, GitHub, Microsoft, passkey ή email."
    assert language_check(answer, QUESTION) == []


def test_english_sentence_flagged():
    issues = language_check("Βεβαίως. Open the security page now.", QUESTION)
    assert [(i.kind, i.excerpt) for i in issues] == [("english_sentence", "Open the security page now")]


def test_unknown_latin_term_flagged():
    issues = language_check("Άνοιξε το dashboard σου.", QUESTION)
    assert [(i.kind, i.excerpt) for i in issues] == [("term_not_allowed", "dashboard")]


@pytest.mark.parametrize("answer", ["Πήγαινε στον logariasmos σου.", "kalimera, όλα καλά;"])
def test_greeklish_flagged(answer):
    assert kinds(answer) == {"greeklish"}


@pytest.mark.parametrize(
    "answer",
    [
        "Αναζητήστε επιλογή για passkey στις ρυθμίσεις.",
        "Μπορείτε να το κάνετε από εκεί.",
        "Ανοίξτε την Ασφάλεια.",
        "Το email σας δεν άλλαξε.",
        "Συνδεθείτε ξανά.",
        "Δοκιμάστε αργότερα.",
    ],
)
def test_plural_address_flagged(answer):
    assert "plural_address" in kinds(answer)


def test_singular_address_and_words_ending_like_plural_pass():
    answer = (
        "Ούτε τότε ούτε ποτέ αλλάζει μόνο του, ώστε είτε σήμερα είτε σε πέντε μέρες "
        "είμαστε εντάξει. Άνοιξε την Ασφάλεια και πάτησε το κουμπί."
    )
    assert language_check(answer, QUESTION) == []


def test_english_question_allows_english_answer():
    answer = "Open your account security page and add a passkey."
    assert language_check(answer, "How do I set up a passkey?") == []


def test_greeklish_question_does_not_allow_english_answer():
    assert kinds("Open your account security page.", "pos orizo passkey sto logariasmo mou") != set()


def test_code_span_ignored():
    answer = "Τρέξε:\n```\nnpm run build\n```\nή `git status` και δες τη σελίδα https://example.com/help."
    assert language_check(answer, QUESTION) == []


def test_keep_english_terms_are_shown_by_the_interface():
    source = EL_TS.read_text(encoding="utf-8")
    literals = re.findall(r"'(?:[^'\\\n]|\\.)*'|`[^`]*`", source)
    shown = " ".join(s for s in literals if re.search("[α-ωά-ώ]", s)).lower()
    assert [t for t in GLOSSARY["keep_english"] if t.lower() not in shown] == []


def test_prompt_contains_language_rules():
    prompt = system_prompt("ADMIN", date(2026, 11, 29))
    assert "in the singular, as the interface does" in prompt
    assert "Greeklish" in prompt and "undeclined" in prompt
    assert "only when the user writes in English" in prompt
    for term in GLOSSARY["keep_english"]:
        assert term in prompt
    for english, greek in GLOSSARY["greek"].items():
        assert f"{english} → {greek}" in prompt
    assert "Always answer in natural, fluent Greek" not in prompt


def test_answer_harness_uses_the_assistant_language_rules():
    import importlib.util

    from app.prompts import _language_rules

    path = Path(__file__).resolve().parents[2] / "knowledge" / "eval" / "answers" / "language.py"
    spec = importlib.util.spec_from_file_location("harness_language", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    for role in ("ADMIN", "CLIENT", "FREELANCER", "ANONYMOUS"):
        assert module.language_rules(role) == _language_rules(role)
