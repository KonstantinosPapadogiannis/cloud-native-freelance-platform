"""Policy and help texts are written from the platform's behaviour, never from a golden question."""

import re

from corpus.catalogue import REPO
from eval.compare_models import corpus_items
from eval.golden import GOLDEN, SPLITS, load_golden


def squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().casefold()


def test_no_policy_or_help_text_contains_a_golden_question_verbatim():
    texts = {item.ref: squash(item.body) for item in corpus_items(REPO / "docs") if item.kind != "capability"}
    copied = [
        f"{q.id} in {ref}"
        for split in SPLITS
        for q in load_golden(GOLDEN / f"{split}.jsonl")
        for ref, text in texts.items()
        if squash(q.question).rstrip("?;;") in text
    ]

    assert not copied, "golden questions copied into content: " + ", ".join(copied)
