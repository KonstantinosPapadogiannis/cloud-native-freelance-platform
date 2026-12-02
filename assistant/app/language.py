"""Checks an assistant answer against the Greek language standard (shared glossary)."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

Kind = Literal["english_sentence", "term_not_allowed", "greeklish", "plural_address"]

GLOSSARY: dict = json.loads(Path(__file__).with_name("glossary_el.json").read_text(encoding="utf-8"))
_ALLOWED = {term.lower() for term in GLOSSARY["keep_english"]}

# code, links and addresses are quoted material, not the assistant's prose
_IGNORED = re.compile(r"```.*?(?:```|\Z)|`[^`\n]*`|\]\([^)\s]*\)|https?://\S+|\S+@\S+", re.DOTALL)

_WORD = r"[A-Za-z][A-Za-z0-9'’+\-]*"
_LATIN_WORD = re.compile(_WORD)
# Latin words with nothing but spaces, commas or slashes between them
_LATIN_RUN = re.compile(rf"{_WORD}(?:[ \t,/]+{_WORD})*")
_SENTENCE_WORDS = 4

_GREEKLISH = frozenset(
    "kai tha den einai gia pou mou sou apo sto stin ston stis tou tis ton kalimera kalispera "
    "efharisto efxaristo parakalo geia pos orizo thelo mporo mporeis kano kaneis edo ekei "
    "kodikos kodiko logariasmos logariasmo selida rythmiseis aitisi aitiseis minima "
    "eidopoiisi patise anoixe anikse pigaine syndesi sindesi asfaleia".split()
)
_GREEKLISH_ENDING = re.compile(r"(?:asmos|asmo|seis|mera)$")
# words that appear in English questions but never in Greeklish ones
_ENGLISH_HINTS = frozenset("the how do does is are can what why where when my of for you please show".split())

_GREEK_WORD = re.compile(r"[Ά-ώ]+")
_PLURAL_PRONOUNS = frozenset({"σας", "εσείς", "εσάς"})
_PLURAL_ENDINGS = (
    "ετε",
    "έτε",
    "είτε",
    "ατε",
    "άτε",
    "ούτε",
    "εστε",
    "έστε",
    "ήστε",
    "ίστε",
    "ύστε",
    "άστε",
    "όστε",
    "ώστε",
    "είστε",
    "ξτε",
    "ψτε",
    "λτε",
    "ντε",
)
_NOT_PLURAL = frozenset({"είτε", "ούτε", "ώστε", "πέντε"})


@dataclass(frozen=True)
class Issue:
    kind: Kind
    excerpt: str


def _is_allowed(word: str) -> bool:
    parts = [p for p in re.split(r"[+\-]", word.lower()) if p]
    return all(p in _ALLOWED or p.removesuffix("s") in _ALLOWED for p in parts)


def _is_greeklish(word: str) -> bool:
    lower = word.lower()
    return lower in _GREEKLISH or bool(_GREEKLISH_ENDING.search(lower))


def _writes_english(question: str) -> bool:
    latin = [w.lower() for w in _LATIN_WORD.findall(question)]
    greek_letters = sum(len(w) for w in _GREEK_WORD.findall(question))
    return (
        sum(map(len, latin)) > greek_letters
        and bool(_ENGLISH_HINTS.intersection(latin))
        and not any(_is_greeklish(w) for w in latin)
    )


def language_check(answer: str, question: str) -> list[Issue]:
    """Findings in an answer; none when the user asked in English."""
    if _writes_english(question):
        return []
    text = _IGNORED.sub("\n", answer)
    issues: list[Issue] = []
    for run in _LATIN_RUN.finditer(text):
        words = _LATIN_WORD.findall(run.group())
        foreign = [w for w in words if not _is_allowed(w)]
        greeklish = [w for w in foreign if _is_greeklish(w)]
        if len(words) >= _SENTENCE_WORDS and foreign and len(greeklish) * 2 < len(foreign):
            issues.append(Issue("english_sentence", run.group()))
            continue
        issues.extend(Issue("greeklish" if w in greeklish else "term_not_allowed", w) for w in foreign)
    for word in _GREEK_WORD.findall(text):
        lower = word.lower()
        if lower in _PLURAL_PRONOUNS or (lower.endswith(_PLURAL_ENDINGS) and lower not in _NOT_PLURAL):
            issues.append(Issue("plural_address", word))
    return issues
