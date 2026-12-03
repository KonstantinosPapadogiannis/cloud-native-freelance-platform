"""Writes the sheet of the pooled review of the dev labels.

    python -m eval.pooled_review result.json --out sheet.md

``result.json`` is what ``eval.compare_models run`` wrote for the current configuration. For every
question the sheet lists what the search returned among its first five and the labels lack. The owner
ticks what also answers the question; ticked ids are added to the labels, none is ever removed.
"""

import argparse
import json
import re
from collections.abc import Mapping, Sequence
from pathlib import Path

from corpus.catalogue import REPO

K = 5
HEADING = re.compile(r"^#{2,3} ((?:H-)?[A-Z]+(?:-[A-Z]+)*-\d+(?:\.\d+)?) (.+)$", re.MULTILINE)


def pooled(detail: Mapping) -> list[str]:
    """The ids among the first ``K`` results that are not labels of the question."""
    return [ref for ref in detail["results"][:K] if ref and ref not in detail["expected"]]


def sheet(details: Sequence[Mapping], headings: Mapping[str, str]) -> str:
    """The Markdown sheet; questions whose first results are all labelled are left out."""
    parts = []
    for detail in details:
        candidates = pooled(detail)
        if not candidates:
            continue
        labels = ", ".join(detail["expected"]) or "καμία (αναπάντητη)"
        boxes = "\n".join(f"- [ ] {ref} {headings.get(ref, '')}".rstrip() for ref in candidates)
        parts.append(
            f"## {detail['id']} ({detail['role']})\n\n{detail['question']}\n\nΣημειωμένα: {labels}\n\n{boxes}\n"
        )
    return "\n".join(parts)


def headings(docs: Path) -> dict[str, str]:
    """The heading of every clause and help section; of a policy, the one of its latest version."""
    paths = sorted(docs.glob("policies/*/*.md")) + sorted(docs.glob("help/*/*.md"))
    return {ref: title for path in paths for ref, title in HEADING.findall(path.read_text(encoding="utf-8"))}


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("result", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    result = json.loads(args.result.read_text(encoding="utf-8"))
    intro = (
        "# Pooled review των ετικετών του dev set\n\n"
        "Τσέκαρε όποιο από τα παρακάτω απαντά **επίσης** στην ερώτηση. Δεν αφαιρείται καμία ετικέτα.\n\n"
    )
    args.out.write_text(intro + sheet(result["questions"], headings(REPO / "docs")), encoding="utf-8")


if __name__ == "__main__":
    main()
