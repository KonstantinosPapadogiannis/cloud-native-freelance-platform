"""Equivalent-evidence evaluation: a second metric beside the golden labels, never instead of them.

The golden labels (``eval/golden/dev.jsonl``) and the metrics in ``eval.metrics`` stay as they are and remain
the gate. Each expected id of a question is one *requirement*. This module lets the owner accept an
*alternative* chunk for a requirement, so a run can tell apart:

- wrong retrieval: nothing acceptable for any requirement is in the top ``k``;
- an accepted alternative: every missed label is covered by an accepted alternative that is in the top ``k``;
- partial coverage: some requirements are met (by the label or by an alternative) and some are not.

Rules, fixed by the owner:

- A requirement is met when its label or any of its accepted alternatives is in the top ``k`` (any-of).
- Different requirements of one question stay all-of: the metric is the share of requirements met.
- An alternative must support the same atomic requirement on its own. Topical relevance or partial
  information is not enough, so ``sufficiency`` must be ``"full"`` and ``evidence`` must be a sentence taken
  verbatim from the alternative chunk.
- Every alternative carries a written justification, the exact claim it covers and who approved it and when.
- Dev only. The test splits are frozen and never read here.

Alternatives live in ``eval/equivalence/dev.jsonl``, one JSON object per line (see its README). With no
alternatives every equivalent metric equals the existing one, which a test pins.

Usage: ``python -m eval.equivalence RUN.json [--k 5] [--out report.json]`` where RUN.json is the output of
``eval.compare_models`` (per question ``results``, best first), as for ``eval.failure_groups``.
"""

import argparse
import json
from collections import Counter
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, fields
from datetime import date
from pathlib import Path

import yaml

from app.chunking import chunk_help, chunk_policy
from corpus.catalogue import REPO, visible_audiences
from corpus.policies import parse_policy
from eval.golden import GOLDEN, load_golden

EQUIVALENCE = Path(__file__).parent / "equivalence"
K = 5
GROUPS = ("wrong_retrieval", "accepted_alternative", "partial")

# label -> the accepted alternative ids of that requirement, for one question
Accepted = Mapping[str, Collection[str]]


class EquivalenceError(ValueError):
    pass


@dataclass(frozen=True)
class Alternative:
    question: str  # a dev question id
    label: str  # one of its expected ids: the requirement this chunk may stand in for
    chunk: str  # the alternative section id
    claim: str  # the atomic claim of the requirement that the chunk supports on its own
    evidence: str  # the sentence of the chunk that supports the claim, verbatim
    sufficiency: str  # "full": the chunk alone answers the requirement; anything less is refused
    justification: str  # the owner's written reason
    approved_by: str
    approved_on: str  # ISO date


FIELDS = {f.name for f in fields(Alternative)}


def corpus_sections(docs: Path = REPO / "docs") -> dict[str, tuple[set[str], str]]:
    """Every published policy clause and help section: id -> (audiences, text)."""
    sections: dict[str, tuple[set[str], str]] = {}
    for path in sorted(docs.glob("policies/*/*.md")):
        policy = parse_policy(path)
        if policy.meta["status"] != "published":
            continue
        chunks = chunk_policy(path.read_text(encoding="utf-8"), _meta(path, policy.meta))
        _add(sections, chunks)
    for path in sorted(docs.glob("help/*/*.md")):
        text = path.read_text(encoding="utf-8")
        head = yaml.safe_load(text.split("---\n")[1])
        _add(sections, chunk_help(text, _meta(path, head)))
    return sections


def load_equivalence(
    path: Path = EQUIVALENCE / "dev.jsonl",
    dev: Path = GOLDEN / "dev.jsonl",
    sections: Mapping[str, tuple[set[str], str]] | None = None,
) -> dict[str, dict[str, set[str]]]:
    """Read and validate the accepted alternatives: question id -> label -> alternative ids.

    A missing or empty file means no alternatives. Anything wrong raises ``EquivalenceError`` naming the line.
    """
    if dev.stem != "dev":
        raise EquivalenceError("alternatives exist for the dev split only")
    questions = {q.id: q for q in load_golden(dev)}
    if sections is None:
        sections = corpus_sections()
    accepted: dict[str, dict[str, set[str]]] = {}
    if not path.exists():
        return accepted
    for number, text in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not text.strip():
            continue
        where = f"{path.name}:{number}"
        alt = _alternative(where, text)
        _check(where, alt, questions, sections)
        labels = accepted.setdefault(alt.question, {})
        if alt.chunk in labels.get(alt.label, set()):
            raise EquivalenceError(f"{where}: {alt.chunk} is already accepted for {alt.label} of {alt.question}")
        labels.setdefault(alt.label, set()).add(alt.chunk)
    return accepted


def requirement_met(results: Sequence[str | None], label: str, accepted: Accepted, k: int = K) -> bool:
    top = set(results[:k])
    return label in top or not top.isdisjoint(accepted.get(label, ()))


def equivalent_recall_at_k(
    results: Sequence[str | None], expected: Collection[str], accepted: Accepted, k: int = K
) -> float:
    """Share of the requirements met in the first ``k`` results; equals ``recall_at_k`` without alternatives."""
    wanted = set(expected)
    if not wanted:
        raise ValueError("recall needs at least one expected id")
    return sum(requirement_met(results, label, accepted, k) for label in wanted) / len(wanted)


def classify(results: Sequence[str | None], expected: Collection[str], accepted: Accepted, k: int = K) -> str | None:
    """Why a question misses on the existing labels, or ``None`` when every label is in the top ``k``."""
    wanted = set(expected)
    top = set(results[:k])
    missing = [label for label in wanted if label not in top]
    if not missing:
        return None
    unmet = [label for label in missing if not requirement_met(results, label, accepted, k)]
    if not unmet:
        return "accepted_alternative"
    if len(unmet) < len(wanted):
        return "partial"
    return "wrong_retrieval"


def equivalence_report(
    run: Mapping,
    accepted: Mapping[str, Accepted],
    dev: Path = GOLDEN / "dev.jsonl",
    k: int = K,
) -> dict:
    """The existing and the equivalent metrics side by side, and one row per question that misses."""
    results = {q["id"]: q["results"] for q in run["questions"]}
    old_recall, new_recall, old_any, new_any, old_all, new_all, rows = [], [], [], [], [], [], []
    for q in load_golden(dev):
        if q.unanswerable:
            continue
        found, alts = results[q.id], accepted.get(q.id, {})
        top = set(found[:k])
        hits = [e in top for e in q.expected]
        met = [requirement_met(found, e, alts, k) for e in q.expected]
        old_recall.append(sum(hits) / len(hits))
        new_recall.append(sum(met) / len(met))
        old_any.append(any(hits))
        new_any.append(any(met))
        old_all.append(all(hits))
        new_all.append(all(met))
        group = classify(found, q.expected, alts, k)
        if group is not None:
            rows.append(_row(q.id, group, q.role, q.expected, found, alts, k))
    count = len(old_recall)
    return {
        "k": k,
        "questions": count,
        "existing": {"recall": _mean(old_recall), "any": _mean(old_any), "all": _mean(old_all)},
        "equivalent": {"recall": _mean(new_recall), "any": _mean(new_any), "all": _mean(new_all)},
        "groups": {name: sum(r["group"] == name for r in rows) for name in GROUPS},
        "rows": rows,
    }


def _row(question_id, group, role, expected, found, alts, k) -> dict:
    top = set(found[:k])
    missed = {e: _rank(found, e) for e in expected if e not in top}
    credited = {}
    for label in missed:
        hit = next((a for a in sorted(alts.get(label, ())) if a in top), None)
        if hit is not None:
            credited[label] = {"chunk": hit, "rank": _rank(found, hit)}
    return {"id": question_id, "group": group, "role": role, "missed": missed, "credited": credited}


def _rank(results: Sequence[str | None], clause_id: str) -> int | None:
    return results.index(clause_id) + 1 if clause_id in results else None


def _mean(values: Sequence[float | bool]) -> float:
    return sum(values) / len(values)


def _alternative(where: str, text: str) -> Alternative:
    try:
        item = json.loads(text)
    except json.JSONDecodeError as error:
        raise EquivalenceError(f"{where}: not JSON: {error}") from error
    if not isinstance(item, dict) or set(item) != FIELDS:
        raise EquivalenceError(f"{where}: expected exactly the fields {sorted(FIELDS)}")
    if not all(isinstance(v, str) and v.strip() for v in item.values()):
        raise EquivalenceError(f"{where}: every field needs text")
    return Alternative(**item)


def _check(where: str, alt: Alternative, questions: Mapping, sections: Mapping) -> None:
    question = questions.get(alt.question)
    if question is None:
        raise EquivalenceError(f"{where}: {alt.question} is not a dev question")
    if question.unanswerable:
        raise EquivalenceError(f"{where}: {alt.question} is unanswerable and has no requirements")
    if alt.label not in question.expected:
        raise EquivalenceError(f"{where}: {alt.label} is not an expected id of {alt.question}")
    if alt.chunk == alt.label or alt.chunk in question.expected:
        raise EquivalenceError(f"{where}: {alt.chunk} is already a label of {alt.question}, not an alternative")
    if alt.chunk not in sections:
        raise EquivalenceError(f"{where}: {alt.chunk} is not a published section")
    if alt.sufficiency != "full":
        raise EquivalenceError(
            f'{where}: sufficiency must be "full": a chunk that gives only part of the requirement is not an alternative'
        )
    audiences, body = sections[alt.chunk]
    if visible_audiences(question.role).isdisjoint(audiences):
        raise EquivalenceError(f"{where}: {alt.chunk} is not readable by {question.role}")
    if _squash(alt.evidence) not in _squash(body):
        raise EquivalenceError(f"{where}: evidence is not a verbatim part of {alt.chunk}")
    try:
        date.fromisoformat(alt.approved_on)
    except ValueError as error:
        raise EquivalenceError(f"{where}: approved_on must be an ISO date") from error


def _squash(text: str) -> str:
    return " ".join(text.split())


def _add(sections: dict[str, tuple[set[str], str]], chunks) -> None:
    for chunk in chunks:
        audiences, body = sections.get(chunk.clause_id, (set(), ""))
        sections[chunk.clause_id] = (audiences | set(chunk.audiences), f"{body}\n{chunk.body}".strip())


def _meta(path: Path, head: dict) -> dict:
    return {
        "ref": path.as_posix(),
        "title": head["title"],
        "url": "",
        "audiences": head["audiences"],
        "effective_from": date.min,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("run", type=Path)
    parser.add_argument("--equivalence", type=Path, default=EQUIVALENCE / "dev.jsonl")
    parser.add_argument("--dev", type=Path, default=GOLDEN / "dev.jsonl")
    parser.add_argument("--k", type=int, default=K)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    report = equivalence_report(
        json.loads(args.run.read_text(encoding="utf-8")),
        load_equivalence(args.equivalence, args.dev),
        args.dev,
        args.k,
    )
    print(f"answerable questions: {report['questions']}, k={report['k']}")
    print(f"{'':22}{'existing':>10}{'equivalent':>12}")
    for name in ("recall", "any", "all"):
        print(f"{name + f'@{args.k}':22}{report['existing'][name]:>10.4f}{report['equivalent'][name]:>12.4f}")
    counts = Counter({name: report["groups"][name] for name in GROUPS})
    for name in GROUPS:
        print(f"{name}: {counts[name]}")
    print(f"misses on the existing labels: {len(report['rows'])}")
    if args.out:
        args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
