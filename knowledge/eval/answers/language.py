"""The assistant's language rules, for the answer harness.

The harness measures what the assistant would say, so its prompt carries the same rules as
``assistant/app/prompts.py``. ``assistant/tests/test_language.py`` fails when the two texts differ.
"""

import json
from pathlib import Path

_GLOSSARY_PATH = Path(__file__).resolve().parents[3] / "assistant" / "app" / "glossary_el.json"


def language_rules(role: str, glossary: dict | None = None) -> str:
    glossary = glossary or json.loads(_GLOSSARY_PATH.read_text(encoding="utf-8"))
    # "admin" is a role name: other roles' prompts never mention it
    keep = ", ".join(t for t in glossary["keep_english"] if t != "admin" or role == "ADMIN")
    greek = "; ".join(f"{en} → {el}" for en, el in glossary["greek"].items())
    return (
        "- Answer in natural, correct Greek. Keep answers short and precise.\n"
        '- Address the user in the singular, as the interface does ("πάτησε", '
        '"ο λογαριασμός σου"), never in the plural. This holds when you and someone else do '
        'something together: make the user the subject (write «τις διαφωνίες τις λύνεις με τον '
        'πελάτη», not «τις λύνετε»).\n'
        f"- Keep only these terms in English, in Latin script and undeclined: {keep}.\n"
        f"- Use the Greek word for every other term: {greek}.\n"
        "- Never write English sentences or Greeklish. Names and titles returned by your tools "
        "stay as they are.\n"
        "- Answer in English only when the user writes in English.\n"
    )
