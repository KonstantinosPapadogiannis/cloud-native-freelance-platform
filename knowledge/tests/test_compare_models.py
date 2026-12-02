"""The model comparison: corpus assembly, threshold calibration, the choice rule and one measured run."""

from datetime import date

import psycopg
import pytest
from test_app import IMAGE, SCHEMA, wait_for
from testcontainers.core.container import DockerContainer

from app.chunking import section_hash
from app.embedding import FakeEmbedder
from app.ingest import IngestItem, IngestRequest, chunk_item, ingest
from app.retrieval import search
from corpus.catalogue import CAPABILITIES, REPO, load_catalogue, visible_audiences
from eval import compare_models
from eval.compare_models import calibrate, choose, corpus_items, indexed_questions, measure, passes
from eval.golden import GOLDEN, corpus_audiences, load_golden

AS_OF = date(2026, 12, 1)


def test_corpus_holds_every_expected_id_and_every_catalogue_entry():
    items = corpus_items(REPO / "docs")
    bodies = "".join(item.body for item in items)

    assert all(clause in bodies for clause in corpus_audiences())
    assert sorted(i.ref for i in items if i.kind == "capability") == sorted(
        entry.id for entry in load_catalogue(CAPABILITIES)
    )
    assert "{{CONTACT_EMAIL}}" not in bodies


def test_corpus_items_follow_the_backend_assembler():
    items = {(item.kind, item.ref): item for item in corpus_items(REPO / "docs")}

    terms = items["policy", "terms/1"]
    assert (terms.url, terms.effective_from, terms.effective_to) == ("/policies/terms/v/1", date(2026, 12, 1), None)
    pending = items["help", "public-pending"]
    assert (pending.url, pending.effective_from, pending.audiences) == ("/pending", date(1, 1, 1), ["PUBLIC"])
    assert pending.body.startswith("# ")


def test_threshold_refuses_the_most_without_exceeding_the_false_refusals():
    scores = {"a1": 0.9, "a2": 0.8, "a3": 0.4, "u1": 0.5, "u2": 0.3}
    answerable, unanswerable = ["a1", "a2", "a3"], ["u1", "u2"]

    assert calibrate(scores, answerable, unanswerable, max_false=0.0) == pytest.approx(0.35)
    assert calibrate(scores, answerable, unanswerable, max_false=0.34) == pytest.approx(0.65)


def test_threshold_is_unset_when_no_cut_helps():
    assert calibrate({"a": 0.2, "u": 0.9}, ["a"], ["u"], max_false=0.0) is None


def test_a_question_without_hits_is_refused_at_any_threshold():
    assert not passes(None, None)
    assert passes(0.1, None)
    assert passes(0.5, 0.5)
    assert not passes(0.4, 0.5)
    # The missing hit already uses up the allowed false refusals, so nothing else may be cut.
    scores = {"a1": None, "a2": 0.6, "u": 0.5}
    assert calibrate(scores, ["a1", "a2"], ["u"], max_false=0.5) == pytest.approx(0.55)


def row(config, recall, size, p95=100.0, rss=1000.0, reference=False):
    return {
        "config": config,
        "recall": recall,
        "weights_bytes": size,
        "p95_ms": p95,
        "peak_rss_mib": rss,
        "reference": reference,
    }


def test_choose_takes_the_smallest_within_the_margin_of_the_best():
    rows = [row("big", 0.92, 900), row("middle", 0.90, 500), row("small", 0.89, 200)]

    assert choose(rows)["config"] == "middle"


def test_choose_ignores_references_and_configurations_over_a_gate():
    rows = [
        row("reference", 0.99, 1, reference=True),
        row("slow", 0.97, 100, p95=1500.1),
        row("heavy", 0.96, 100, rss=3072.1),
        row("fits", 0.80, 900, p95=1500.0, rss=3072.0),
    ]

    assert choose(rows)["config"] == "fits"
    assert choose(rows[:3]) is None


@pytest.fixture(scope="module")
def conn():
    container = DockerContainer(IMAGE).with_env("POSTGRES_PASSWORD", "test").with_exposed_ports(5432)
    with container:
        url = (
            f"postgresql://postgres:test@{container.get_container_host_ip()}:"
            f"{container.get_exposed_port(5432)}/postgres"
        )
        wait_for(url)
        with psycopg.connect(url, autocommit=True) as connection:
            connection.execute(SCHEMA)
            ingest(
                connection,
                FakeEmbedder(),
                IngestRequest(corpus_hash="hash", model="fake", items=corpus_items(REPO / "docs")),
            )
            yield connection


class WordReranker:
    def score(self, query, passages):
        words = set(query.lower().split())
        return [float(len(words & set(p.lower().split()))) for p in passages]


@pytest.mark.parametrize("reranker", [None, WordReranker()], ids=["dense", "reranked"])
def test_measure_decides_as_search_does(conn, reranker, monkeypatch):
    questions = load_golden(GOLDEN / "dev.jsonl")[:12]
    threshold = 2.0 if reranker else 0.2

    result = measure(
        conn, FakeEmbedder(), reranker, questions, AS_OF, runs=2, threshold=threshold, warmup=questions[:1]
    )

    monkeypatch.setenv("KNOWLEDGE_MIN_RERANK_SCORE" if reranker else "KNOWLEDGE_MIN_SIMILARITY", str(threshold))
    for question, measured in zip(questions, result["questions"], strict=True):
        found = search(conn, FakeEmbedder(), reranker, question.question, visible_audiences(question.role), AS_OF)
        assert measured["outcome"] == found.outcome, question.id
        if found.items:
            assert measured["results"] == [hit.clause_id for hit in found.items]
    assert (result["leakage"], result["samples"]) == (0, 2 * len(questions))
    assert 0 < result["p50_ms"] <= result["p95_ms"]


def test_measure_calibrates_when_no_threshold_is_given(conn, monkeypatch):
    # A threshold left in the environment must not hide results from the measurement.
    monkeypatch.setenv("KNOWLEDGE_MIN_SIMILARITY", "2")
    questions = load_golden(GOLDEN / "dev.jsonl")

    result = measure(conn, FakeEmbedder(), None, questions, AS_OF, runs=1)

    assert result["false_abstention"] <= 0.05
    assert all(q["results"] for q in result["questions"])
    assert result["recall_gated"] <= result["recall"]


def test_weights_leave_out_a_model_stored_inside_another(tmp_path):
    for path, size in {
        "a/config.json": 1,
        "a/onnx/model.onnx": 10,
        "a/fp32/config.json": 100,
        "a/fp32/onnx/model.onnx": 1000,
    }.items():
        file = tmp_path / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(b"x" * size)

    assert compare_models.weights_bytes(tmp_path, ["a"]) == 11
    assert compare_models.weights_bytes(tmp_path, ["a", "a/fp32"]) == 1111


def test_indexed_questions_counts_what_the_sections_got_not_what_was_sent():
    item = next(i for i in corpus_items(REPO / "docs") if i.ref == "accounts/1")
    chunk = chunk_item(item)[0]
    sent = item.model_copy(update={"questions": {}}).model_dump() | {
        "questions": {
            chunk.clause_id: {"hash": section_hash(chunk), "questions": ["α", "β"]},
            "ACC-9.9": {"hash": "gone", "questions": ["γ"]},
        }
    }

    assert indexed_questions([IngestItem(**sent)]) == 2
