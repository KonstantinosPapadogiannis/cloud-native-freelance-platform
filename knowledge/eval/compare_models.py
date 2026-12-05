"""Measures retrieval on the golden questions for each candidate model configuration.

    python -m eval.compare_models run --config bge-int8 --db URL --split dev --out result.json
    python -m eval.compare_models run --config bge-int8 --db URL --split test --threshold 0.5 --out result.json
    python -m eval.compare_models choose result.json ...

One process measures one configuration, so that its peak memory is its own. The database must be a
throwaway one with the knowledge schema and no active build. Thresholds are calibrated on the dev split
only; the test split takes the threshold as given and is checked against its recorded hash.
"""

import argparse
import json
import os
import resource
import time
from collections.abc import Collection, Mapping, Sequence
from datetime import date
from itertools import pairwise
from pathlib import Path

import numpy as np
import psycopg
import yaml

from app import builds
from app.embedding import Embedder, load_embedder
from app.ingest import IngestItem, IngestRequest, chunk_item, ingest
from app.reranking import load_reranker
from app.retrieval import ID, Reranker, best_similarity, lexical_search, search
from corpus.catalogue import REPO, load_catalogue, visible_audiences
from corpus.policies import parse_policy
from eval.golden import GOLDEN, Question, frozen_hash, load_golden, split_hash
from eval.metrics import (
    ABSTAINED,
    abstention_rate,
    false_abstention_rate,
    leakage,
    recall_at_k,
)
from eval.questions import attach

K = 5
# The day the newest policy versions apply; on an earlier day their clauses are not searchable.
AS_OF = date(2026, 12, 3)
DEV_RUNS = 3
# Gates of the design: false abstention, recall margin for the choice, retrieval p95 and memory.
MAX_FALSE_ABSTENTION = 0.05
RECALL_MARGIN = 0.02
MAX_P95_MS = 1500.0
MAX_RSS_MIB = 3072.0
THRESHOLD_SETTINGS = ("KNOWLEDGE_MIN_SIMILARITY", "KNOWLEDGE_MIN_RERANK_SCORE")

BGE = "onnx-community/bge-m3-ONNX"
BGE_RERANKER = "onnx-community/bge-reranker-v2-m3-ONNX"
GTE = "onnx-community/gte-multilingual-base"
GTE_RERANKER = "onnx-community/gte-multilingual-reranker-base"
E5 = "Xenova/multilingual-e5-base"
BGE_FP32 = "BAAI/bge-m3"
BGE_RERANKER_FP32 = "onnx-community/bge-reranker-v2-m3-ONNX/fp32"

# name: (embedder, reranker, quality reference only)
CONFIGS: dict[str, tuple[str, str | None, bool]] = {
    "bge-int8-rerank": (BGE, BGE_RERANKER, False),
    "bge-int8": (BGE, None, False),
    "bge-fp32-rerank": (BGE_FP32, BGE_RERANKER_FP32, True),
    "bge-fp32": (BGE_FP32, None, True),
    "gte-rerank": (GTE, GTE_RERANKER, False),
    "gte": (GTE, None, False),
    "e5": (E5, None, False),
}


def corpus_items(docs: Path) -> list[IngestItem]:
    """What the backend's ``KnowledgeCorpusAssembler`` sends, read from ``docs`` instead of the registry."""
    policies = {}
    for path in docs.glob("policies/*/*.md"):
        policy = parse_policy(path)
        if policy.meta["status"] == "published":
            text = path.read_text(encoding="utf-8")
            policies[policy.meta["slug"], policy.meta["version"]] = (policy.meta, text)
    items = []
    for (slug, version), (meta, text) in sorted(policies.items()):
        later = [policies[s, v][0] for s, v in sorted(policies) if s == slug and v > version]
        items.append(
            IngestItem(
                kind="policy",
                ref=f"{slug}/{version}",
                title=meta["title"],
                url=f"/policies/{slug}/v/{version}",
                audiences=sorted(meta["audiences"]),
                effective_from=meta["effective_from"],
                effective_to=later[0]["effective_from"] if later else None,
                body=text.replace("{{CONTACT_EMAIL}}", "contact@ergohub.local"),
            )
        )
    for path in sorted(docs.glob("help/*/*.md")):
        _, head, body = path.read_text(encoding="utf-8").split("---\n", 2)
        meta = yaml.safe_load(head)
        routes = meta.get("routes") or [None]
        items.append(
            IngestItem(
                kind="help",
                ref=meta["id"],
                title=meta["title"],
                url=_page(routes[0]),
                audiences=meta["audiences"],
                effective_from=date(1, 1, 1),
                body=body.lstrip(),
            )
        )
    for entry in load_catalogue(docs / "capabilities"):
        items.append(
            IngestItem(
                kind="capability",
                ref=entry.id,
                title=entry.title,
                url=_page(entry.route),
                audiences=entry.roles,
                meta={"roles": entry.roles, "steps": entry.steps},
            )
        )
    return sorted(items, key=lambda item: (item.kind, item.ref))


def passes(score: float | None, threshold: float | None) -> bool:
    """Whether a question with this evidence score is answered; ``None`` as score means no hit at all."""
    return score is not None and (threshold is None or score >= threshold)


def calibrate(
    scores: Mapping[str, float | None],
    answerable: Collection[str],
    unanswerable: Collection[str],
    max_false: float = MAX_FALSE_ABSTENTION,
) -> float | None:
    """The threshold that refuses the most unanswerable questions within ``max_false`` false refusals.

    Cuts lie halfway between neighbouring scores. Of equally good ones, the one refusing fewer
    answerable questions wins, then the lowest. ``None`` when no cut does better than none.
    """

    def rates(threshold):
        outcomes = {i: "ok" if passes(s, threshold) else ABSTAINED for i, s in scores.items()}
        return (abstention_rate(outcomes, unanswerable), false_abstention_rate(outcomes, answerable))

    seen = sorted({s for s in scores.values() if s is not None})
    best, best_key = None, (rates(None)[0], -rates(None)[1])
    for low, high in pairwise(seen):
        threshold = (low + high) / 2
        refused, false = rates(threshold)
        if false <= max_false and (refused, -false) > best_key:
            best, best_key = threshold, (refused, -false)
    return best


def choose(rows: Sequence[Mapping]) -> Mapping | None:
    """The smallest configuration within the recall margin of the best one that meets both gates.

    Quality references and configurations over the latency or memory gate do not take part.
    """
    eligible = [
        r for r in rows if not r["reference"] and r["p95_ms"] <= MAX_P95_MS and r["peak_rss_mib"] <= MAX_RSS_MIB
    ]
    if not eligible:
        return None
    floor = max(r["recall"] for r in eligible) - RECALL_MARGIN - 1e-9
    return min((r for r in eligible if r["recall"] >= floor), key=lambda r: r["weights_bytes"])


def weights_bytes(models_dir: Path, names: Sequence[str]) -> int:
    """The size of the files of the named models.

    A directory with its own ``config.json`` below a model is another model, such as fp32 reference weights.
    """
    total = 0
    for name in names:
        root = models_dir / name
        nested = [c.parent for c in root.rglob("config.json") if c.parent != root]
        total += sum(
            f.stat().st_size for f in root.rglob("*") if f.is_file() and not any(f.is_relative_to(d) for d in nested)
        )
    return total


def measure(
    conn: psycopg.Connection,
    embedder: Embedder,
    reranker: Reranker | None,
    questions: list[Question],
    as_of: date,
    runs: int,
    threshold: float | None = None,
    warmup: Sequence[Question] = (),
    calibrated: bool | None = None,
) -> dict:
    """Metrics of one configuration over ``questions`` against the active build.

    Searches run without a threshold, so that the ranking of refused questions is still seen, and the
    outcome is decided afterwards with the rule of ``search``. Without a ``threshold`` one is calibrated
    on these questions, unless ``calibrated`` is false. ``runs`` timed passes follow the untimed
    ``warmup``; results come from the first.
    """
    if calibrated is None:
        calibrated = threshold is None
    for name in THRESHOLD_SETTINGS:
        os.environ.pop(name, None)
    for q in warmup:
        search(conn, embedder, reranker, q.question, visible_audiences(q.role), as_of, K)

    latencies, first = [], {}
    for _ in range(runs):
        for q in questions:
            audiences = visible_audiences(q.role)
            started = time.perf_counter()
            found = search(conn, embedder, reranker, q.question, audiences, as_of, K)
            latencies.append((time.perf_counter() - started) * 1000)
            first.setdefault(q.id, found)

    build_id = builds.active_build(conn)[0]
    readable = dict(
        conn.execute("SELECT id, audiences FROM knowledge.chunk WHERE build_id = %s", (build_id,)).fetchall()
    )
    scores, leaked = {}, 0
    for q in questions:
        audiences = visible_audiences(q.role)
        items = first[q.id].items
        leaked += leakage([readable[hit.chunk_id] for hit in items], q.role)
        if reranker is None:
            scores[q.id] = _similarity(conn, build_id, embedder, q.question, audiences, as_of)
        else:
            scores[q.id] = items[0].score if items else None

    answerable = [q.id for q in questions if not q.unanswerable]
    unanswerable = [q.id for q in questions if q.unanswerable]
    if calibrated:
        threshold = calibrate(scores, answerable, unanswerable)
    outcomes = {i: "ok" if passes(s, threshold) else ABSTAINED for i, s in scores.items()}

    details = []
    for q in questions:
        results = [hit.clause_id for hit in first[q.id].items]
        details.append(
            {
                "id": q.id,
                "kind": q.kind,
                "role": q.role,
                "question": q.question,
                "expected": q.expected,
                "results": results,
                "refs": [hit.clause_id or hit.ref for hit in first[q.id].items],
                "score": None if scores[q.id] == float("inf") else scores[q.id],
                "outcome": outcomes[q.id],
                "recall": None if q.unanswerable else recall_at_k(results, q.expected, K),
            }
        )
    recalls = [d for d in details if d["recall"] is not None]
    return {
        "threshold": threshold,
        "recall": float(np.mean([d["recall"] for d in recalls])),
        "recall_gated": float(np.mean([d["recall"] if d["outcome"] == "ok" else 0.0 for d in recalls])),
        "abstention": abstention_rate(outcomes, unanswerable),
        "false_abstention": false_abstention_rate(outcomes, answerable),
        "leakage": leaked,
        "p50_ms": float(np.percentile(latencies, 50)),
        "p95_ms": float(np.percentile(latencies, 95)),
        "samples": len(latencies),
        "questions": details,
    }


def _similarity(conn, build_id, embedder, query, audiences, as_of) -> float | None:
    """The score ``search`` compares with its threshold when there is no reranker."""
    named = {i.upper() for i in ID.findall(query)}
    if named and any(
        (hit.clause_id or "").upper() in named for hit in lexical_search(conn, build_id, query, audiences, as_of)
    ):
        return float("inf")
    vector = embedder.embed([query], "query")[0]
    return best_similarity(conn, build_id, vector, audiences, as_of)


def indexed_questions(items: Sequence[IngestItem]) -> int:
    """How many of the sent questions the sections of ``items`` take."""
    return sum(len(c.questions) for item in items for c in chunk_item(item))


def _page(route: str | None) -> str:
    return "/" if route is None or ":" in route else route


def _run(args: argparse.Namespace) -> None:
    split = GOLDEN / f"{args.split}.jsonl"
    if args.split == "test":
        if args.threshold is None:
            raise SystemExit("the test split takes the threshold calibrated on dev: --threshold X|none")
        if split_hash(split) != frozen_hash(GOLDEN / "test.sha256"):
            raise SystemExit("the frozen test split has changed")
    elif args.threshold is not None:
        raise SystemExit("the dev split calibrates its own threshold")
    questions = load_golden(split)
    embedder_name, reranker_name, reference = CONFIGS[args.config]
    embedder = load_embedder(args.models, embedder_name)
    reranker = load_reranker(args.models, reranker_name) if reranker_name else None

    with psycopg.connect(args.db, autocommit=True) as conn:
        if builds.active_build(conn) is not None:
            raise SystemExit("the database already has an active build; use a fresh one")
        items = corpus_items(REPO / "docs")
        if args.questions is not None:
            items = attach(items, json.loads(args.questions.read_text(encoding="utf-8")))
        started = time.perf_counter()
        built = ingest(conn, embedder, IngestRequest(corpus_hash=args.config, model=embedder.name, items=items))
        ingest_seconds = time.perf_counter() - started
        threshold = None if args.threshold in (None, "none") else float(args.threshold)
        result = measure(
            conn,
            embedder,
            reranker,
            questions,
            args.as_of,
            runs=DEV_RUNS if args.split == "dev" else 1,
            threshold=threshold,
            calibrated=args.split == "dev",
            # The test questions are asked once only, so the dev ones warm the service up.
            warmup=load_golden(GOLDEN / "dev.jsonl"),
        )

    weights = [name for name in (embedder_name, reranker_name) if name]
    result = {
        "config": args.config,
        "split": args.split,
        "embedder": embedder_name,
        "reranker": reranker_name,
        "reference": reference,
        "as_of": args.as_of.isoformat(),
        "chunks": built.chunks,
        "ingest_seconds": ingest_seconds,
        "questions_file": None if args.questions is None else args.questions.name,
        "indexed_questions": indexed_questions(items),
        "weights_bytes": weights_bytes(args.models, weights),
        "peak_rss_mib": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024,
        "cgroup_peak_mib": _cgroup_mib("memory.peak"),
        "cgroup_swap_peak_mib": _cgroup_mib("memory.swap.peak"),
        **result,
    }
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k != "questions"}, indent=1))


def _cgroup_mib(name: str) -> float | None:
    """A memory counter of the container (cgroup v2); it includes the page cache."""
    path = Path("/sys/fs/cgroup") / name
    return int(path.read_text()) / 2**20 if path.is_file() else None


def _choose(args: argparse.Namespace) -> None:
    rows = [json.loads(path.read_text(encoding="utf-8")) for path in args.results]
    print("config recall recall_gated abstention false_abstention leakage threshold p50_ms p95_ms rss_mib weights_mib")
    for r in rows:
        threshold = "none" if r["threshold"] is None else f"{r['threshold']:.4f}"
        print(
            f"{r['config']} {r['recall']:.3f} {r['recall_gated']:.3f} {r['abstention']:.3f} "
            f"{r['false_abstention']:.3f} {r['leakage']} {threshold} {r['p50_ms']:.0f} "
            f"{r['p95_ms']:.0f} {r['peak_rss_mib']:.0f} {r['weights_bytes'] / 2**20:.0f}"
        )
    chosen = choose(rows)
    print("chosen:", chosen["config"] if chosen else "none meets the gates")


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(required=True)
    run = commands.add_parser("run", help="measure one configuration")
    run.add_argument("--config", choices=CONFIGS, required=True)
    run.add_argument("--db", required=True)
    run.add_argument("--split", choices=("dev", "test"), required=True)
    run.add_argument("--threshold")
    run.add_argument("--questions", type=Path, help="search questions of the sections (eval.questions)")
    run.add_argument("--as-of", type=date.fromisoformat, default=AS_OF, help="the day the corpus applies (default: AS_OF)")
    run.add_argument("--models", type=Path, default=Path("/models"))
    run.add_argument("--out", type=Path, required=True)
    run.set_defaults(handler=_run)
    pick = commands.add_parser("choose", help="tabulate dev results and apply the choice rule")
    pick.add_argument("results", nargs="+", type=Path)
    pick.set_defaults(handler=_choose)
    args = parser.parse_args(argv)
    args.handler(args)


if __name__ == "__main__":
    main()
