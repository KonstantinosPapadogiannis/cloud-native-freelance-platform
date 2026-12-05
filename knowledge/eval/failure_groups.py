"""Why answerable dev questions miss Recall@5: one group per miss, from a measured run.

Usage: ``python -m eval.failure_groups RUN.json [--out groups.json]`` where RUN.json is the output of
``eval.compare_models`` (per question ``results``, best first). Labels come from the current dev file, not
from the run, so a relabelled question is grouped by its new ``expected``.

A group is decided by the first rule that matches, in this order, so groups are disjoint:

1. ``ambiguous``: the question is one of ``AMBIGUOUS``, a judgement of the builder (the data cannot tell).
2. ``indirect_payment``: a missed id is one of the payment clauses ``PAYMENT``.
3. ``own_help_article``: a missed id is a help article (``H-*``).
4. ``sibling_clause``: at least one expected id is in the top K and another one is not.
5. ``nothing_found``: no expected id is in the top K.
"""

import argparse
import json
from collections import Counter
from collections.abc import Mapping, Sequence
from pathlib import Path

from eval.golden import GOLDEN, load_golden

K = 5
PAYMENT = frozenset({"TERMS-2.1", "MSG-2.2", "PROJ-6.1"})
# Questions that name no topic («Τι δικαιώματα έχω;»): several readings are right, none is singled out.
AMBIGUOUS = frozenset({"dev-066", "dev-072", "dev-074", "dev-075", "dev-079"})
GROUPS = ("ambiguous", "indirect_payment", "own_help_article", "sibling_clause", "nothing_found")


def group_of(question_id: str, expected: Sequence[str], results: Sequence[str | None], k: int = K) -> str | None:
    """The group of one answerable question, or ``None`` when it has no miss in the first ``k``."""
    top = set(results[:k])
    missed = [e for e in expected if e not in top]
    if not missed:
        return None
    if question_id in AMBIGUOUS:
        return "ambiguous"
    if PAYMENT.intersection(missed):
        return "indirect_payment"
    if any(e.startswith("H-") for e in missed):
        return "own_help_article"
    if len(missed) < len(set(expected)):
        return "sibling_clause"
    return "nothing_found"


def failure_groups(run: Mapping, dev: Path = GOLDEN / "dev.jsonl", k: int = K) -> list[dict]:
    results = {q["id"]: q["results"] for q in run["questions"]}
    out = []
    for q in load_golden(dev):
        if q.unanswerable:
            continue
        group = group_of(q.id, q.expected, results[q.id], k)
        if group is None:
            continue
        top = results[q.id][:k]
        ranks = {e: (results[q.id].index(e) + 1 if e in results[q.id] else None) for e in q.expected if e not in top}
        out.append({"id": q.id, "group": group, "role": q.role, "missed": ranks})
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("run", type=Path)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    rows = failure_groups(json.loads(args.run.read_text(encoding="utf-8")))
    counts = Counter(r["group"] for r in rows)
    for name in GROUPS:
        print(f"{name}: {counts.get(name, 0)}")
    print(f"misses: {len(rows)}")
    if args.out:
        args.out.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
