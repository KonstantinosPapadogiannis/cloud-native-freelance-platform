import unicodedata
from dataclasses import replace
from datetime import date

import numpy as np
import psycopg
import pytest
from test_app import IMAGE, SCHEMA, wait_for
from testcontainers.core.container import DockerContainer

from app import builds
from app.chunking import Chunk, embed_text
from app.embedding import FakeEmbedder
from app.retrieval import (
    best_similarity,
    build_tsquery,
    dense_search,
    lexical_search,
    search,
)
from corpus.catalogue import visible_audiences

TODAY = date(2026, 11, 30)
ROLES = [None, "CLIENT", "FREELANCER", "ADMIN"]
# Large enough to return every candidate of the fixture.
ALL = 100

EMBEDDER = FakeEmbedder()


def chunk(ref, audiences, body, clause_id=None, title="Οδηγίες", start=date(2025, 1, 1), end=None):
    section = f"{clause_id} {ref}" if clause_id else ref
    return Chunk(
        kind="policy" if clause_id else "help",
        ref=ref,
        clause_id=clause_id,
        heading_path=f"{title} › {section}",
        title=title,
        url=f"/help/{ref}",
        audiences=audiences,
        effective_from=start,
        effective_to=end,
        body=body,
    )


# Every chunk speaks of «χρήστη», so one query reaches all of them lexically.
CORPUS = [
    chunk("public", ["PUBLIC"], "Ο επισκέπτης βλέπει το προφίλ του χρήστη."),
    chunk("signed-in", ["SIGNED_IN"], "Ο συνδεδεμένος χρήστη αλλάζει κωδικό."),
    chunk("client", ["CLIENT"], "Ο πελάτης δημοσιεύει έργο ως χρήστη."),
    chunk("freelancer", ["FREELANCER"], "Ο χρήστη υποβάλλει πρόταση."),
    chunk("shared", ["CLIENT", "FREELANCER"], "Η αξιολόγηση του χρήστη γίνεται μετά το έργο."),
    chunk("admin", ["ADMIN"], "Εγκρίνω χρήστη από τη λίστα εκκρεμών εγγραφών."),
    chunk("review-rule", ["PUBLIC"], "Κάθε χρήστη βαθμολογεί μία φορά.", clause_id="REV-3.2"),
    chunk("review-next", ["PUBLIC"], "Ο χρήστη δεν σβήνει βαθμό.", clause_id="REV-3.20"),
    chunk(
        "terms-v1",
        ["PUBLIC"],
        "Προθεσμία χρήστη: επτά ημέρες.",
        clause_id="TRM-1.1",
        start=date(2025, 1, 1),
        end=date(2026, 6, 1),
    ),
    chunk(
        "terms-v2",
        ["PUBLIC"],
        "Προθεσμία χρήστη: δέκα ημέρες.",
        clause_id="TRM-1.1",
        start=date(2026, 6, 1),
        end=date(2027, 1, 1),
    ),
    chunk("terms-v3", ["PUBLIC"], "Προθεσμία χρήστη: τριάντα ημέρες.", clause_id="TRM-1.1", start=date(2027, 1, 1)),
]


def index(conn, chunks):
    build_id = builds.start_build(conn, EMBEDDER.name, EMBEDDER.dimension, "hash")
    vectors = EMBEDDER.embed([embed_text(c) for c in chunks], "passage")
    asked = [q for c in chunks for q in c.questions]
    builds.add_chunks(conn, build_id, chunks, vectors, EMBEDDER.embed(asked, "query") if asked else [])
    return build_id


@pytest.fixture(scope="module")
def database():
    container = DockerContainer(IMAGE).with_env("POSTGRES_PASSWORD", "test").with_exposed_ports(5432)
    with container:
        url = (
            f"postgresql://postgres:test@{container.get_container_host_ip()}:"
            f"{container.get_exposed_port(5432)}/postgres"
        )
        wait_for(url)
        with psycopg.connect(url, autocommit=True) as conn:
            conn.execute(SCHEMA)
        yield url


@pytest.fixture
def conn(database):
    with psycopg.connect(database, autocommit=True) as connection:
        yield connection
        connection.execute("DELETE FROM knowledge.active_build")
        connection.execute("DELETE FROM knowledge.build")


@pytest.fixture
def corpus(conn):
    builds.activate(conn, index(conn, CORPUS))
    return conn


class WordReranker:
    """Scores a passage by the marker words it contains, and remembers what it was given."""

    def __init__(self, scores):
        self.scores = scores
        self.passages = []

    def score(self, query, passages):
        self.passages = list(passages)
        return [max((s for word, s in self.scores.items() if word in p), default=0.0) for p in passages]


def test_search_given_the_active_build_does_not_look_it_up_again(corpus, monkeypatch):
    active = builds.active_build(corpus)

    def forbidden(_):
        raise AssertionError("the active build was read again")

    monkeypatch.setattr(builds, "active_build", forbidden)

    result = search(corpus, EMBEDDER, None, "Αλλαγή κωδικού", visible_audiences(None), TODAY, build=active)

    assert result.outcome in {"ok", "insufficient_evidence"}


def dense(conn, query, audiences, as_of=TODAY):
    vector = EMBEDDER.embed([query], "query")[0]
    return dense_search(conn, builds.active_build(conn)[0], vector, audiences, as_of, ALL)


def lexical(conn, query, audiences, as_of=TODAY):
    return lexical_search(conn, builds.active_build(conn)[0], query, audiences, as_of, ALL)


def fused(conn, query, audiences, as_of=TODAY):
    return search(conn, EMBEDDER, None, query, audiences, as_of, k=ALL).items


def refs(hits):
    return {hit.ref for hit in hits}


def visible_refs(role, as_of=TODAY):
    return {
        c.ref
        for c in CORPUS
        if visible_audiences(role) & set(c.audiences)
        and c.effective_from <= as_of
        and (c.effective_to is None or c.effective_to > as_of)
    }


def test_tsquery_drops_stopwords(conn):
    query = build_tsquery("Γιατί δεν μπορώ να αξιολογήσω τον πελάτη;")

    terms = query.split(" | ")
    assert terms == ["δεν:*", "μπορώ:*", "αξιολογήσω:*", "πελάτη:*"]
    stemmed = conn.execute("SELECT to_tsquery('greek', %s)::text", (query,)).fetchone()[0]
    assert "γιατ" not in stemmed
    assert "'να'" not in stemmed and "'τον'" not in stemmed


@pytest.mark.parametrize("text", ["ΓΙΑΤΙ ΝΑ ΤΟΝ", "γιατι πως ποια μια", ""])
def test_tsquery_ignores_case_and_accents_of_stopwords(text):
    assert build_tsquery(text) == ""


@pytest.mark.parametrize(
    "question",
    ["γιατι δεν μπορω να αξιολογησω τον πελατη", "ΓΙΑΤΙ ΔΕΝ ΜΠΟΡΩ ΝΑ ΑΞΙΟΛΟΓΗΣΩ ΤΟΝ ΠΕΛΑΤΗ"],
)
def test_tsquery_drops_stopwords_of_a_question_without_accents(question):
    terms = build_tsquery(question).casefold().split(" | ")

    assert terms == [f"{word}:*".casefold() for word in ("δεν", "μπορω", "αξιολογησω", "πελατη")]


def test_tsquery_composes_decomposed_accents():
    assert build_tsquery(unicodedata.normalize("NFD", "πελάτη")) == "πελάτη:*"


def test_tsquery_takes_no_operators_from_the_text():
    assert build_tsquery("έργο & !(πρόταση) | 'x':*") == "έργο:* | πρόταση:* | x:*"


def test_tsquery_leaves_clause_ids_to_the_simple_vector():
    assert build_tsquery("REV-3.2 H-ACC-SEC-1 βαθμός") == "βαθμός:*"


def test_noun_matches_verb_prefix(corpus):
    hits = lexical(corpus, "αξιολογήσω", visible_audiences("CLIENT"))

    assert [hit.ref for hit in hits] == ["shared"]


@pytest.mark.parametrize("query", ["αξιολογησω", "ΑΞΙΟΛΟΓΗΣΩ"])
def test_a_word_without_accents_finds_accented_text(corpus, query):
    hits = lexical(corpus, query, visible_audiences("CLIENT"))

    assert [hit.ref for hit in hits] == ["shared"]


@pytest.mark.parametrize("query", ["REV-3.2", "τι λέει ο rev-3.2;"])
def test_clause_id_found_by_simple_vector(corpus, query):
    hits = lexical(corpus, query, visible_audiences(None))

    assert hits[0].clause_id == "REV-3.2"
    assert "REV-3.20" not in {hit.clause_id for hit in hits}


@pytest.mark.parametrize("role", ROLES)
@pytest.mark.parametrize("find", [dense, lexical, fused], ids=["dense", "lexical", "fused"])
def test_no_leak_dense_lexical_and_fused(corpus, find, role):
    visible = visible_audiences(role)

    hits = find(corpus, "πώς εγκρίνω χρήστη;", visible)

    assert all(visible & set(c.audiences) for c in CORPUS if c.ref in refs(hits))
    # Nothing readable is lost either, so the check above is not passing on an empty result.
    assert refs(hits) == visible_refs(role)


@pytest.mark.parametrize("find", [dense, lexical, fused], ids=["dense", "lexical", "fused"])
def test_no_leak_when_a_freelancer_names_an_admin_screen(corpus, find):
    query = "Εγκρίνω χρήστη από τη λίστα εκκρεμών εγγραφών"

    assert "admin" not in refs(find(corpus, query, visible_audiences("FREELANCER")))
    assert "admin" in refs(find(corpus, query, visible_audiences("ADMIN")))


def test_no_audience_reads_nothing(corpus):
    result = search(corpus, EMBEDDER, None, "χρήστη", set(), TODAY)

    assert (result.outcome, result.items) == ("insufficient_evidence", [])


@pytest.mark.parametrize("find", [dense, lexical, fused], ids=["dense", "lexical", "fused"])
def test_upcoming_version_excluded_today(corpus, find):
    found = refs(find(corpus, "προθεσμία χρήστη", visible_audiences(None)))

    assert "terms-v2" in found
    assert not found & {"terms-v1", "terms-v3"}


@pytest.mark.parametrize("find", [dense, lexical, fused], ids=["dense", "lexical", "fused"])
@pytest.mark.parametrize(
    ("as_of", "version"),
    [(date(2026, 5, 31), "terms-v1"), (date(2026, 6, 1), "terms-v2"), (date(2027, 1, 1), "terms-v3")],
)
def test_as_of_returns_old_version(corpus, find, as_of, version):
    found = refs(find(corpus, "προθεσμία χρήστη", visible_audiences(None), as_of))

    assert {ref for ref in found if ref.startswith("terms-")} == {version}


def test_only_the_active_build_is_searched(corpus):
    index(corpus, [chunk("building", ["PUBLIC"], "Νέο κείμενο για τον χρήστη.")])

    assert "building" not in refs(fused(corpus, "χρήστη", visible_audiences(None)))


def test_search_without_a_build_raises(conn):
    with pytest.raises(LookupError):
        search(conn, EMBEDDER, None, "χρήστη", {"PUBLIC"}, TODAY)


def test_search_with_another_model_raises(corpus):
    with pytest.raises(ValueError, match="fake"):
        search(corpus, FakeEmbedder(name="other"), None, "χρήστη", {"PUBLIC"}, TODAY)


def test_hit_carries_the_chunk(corpus):
    hit = lexical(corpus, "αξιολογήσω", visible_audiences("CLIENT"))[0]

    shared = next(c for c in CORPUS if c.ref == "shared")
    assert (hit.kind, hit.ref, hit.clause_id) == ("help", "shared", None)
    assert (hit.title, hit.url, hit.body) == (shared.title, shared.url, shared.body)
    assert hit.chunk_id > 0 and hit.score > 0


def test_without_a_reranker_word_matches_do_not_reorder_similarity(corpus):
    query = "Εγκρίνω χρήστη από τη λίστα εκκρεμών εγγραφών"
    visible = visible_audiences(None)

    found = [hit.ref for hit in fused(corpus, query, visible)]

    assert found == [hit.ref for hit in dense(corpus, query, visible)]


@pytest.mark.parametrize("named", ["REV-3.2", "rev-3.2"])
def test_without_a_reranker_a_named_clause_comes_first(conn, named):
    query = f"Κείμενο για τον χρήστη {named}"
    others = [chunk(f"c{i}", ["PUBLIC"], f"Κείμενο {i} για τον χρήστη.") for i in range(200)]
    # Words and vector of this clause are far from the question: only its id finds it.
    rule = chunk("rule", ["PUBLIC"], "Βαθμός μία φορά.", clause_id="REV-3.2")
    builds.activate(conn, index(conn, [*others, rule]))
    assert "rule" not in refs(
        dense_search(conn, builds.active_build(conn)[0], EMBEDDER.embed([query], "query")[0], {"PUBLIC"}, TODAY)
    )

    result = search(conn, EMBEDDER, None, query, {"PUBLIC"}, TODAY)

    assert result.items[0].ref == "rule"
    assert len(result.items) == 5


def test_reranker_orders_the_hits(corpus):
    reranker = WordReranker({"κωδικό": 0.9, "πρόταση": 0.5})

    result = search(corpus, EMBEDDER, reranker, "χρήστη", visible_audiences("FREELANCER"), TODAY, k=2)

    assert [(h.ref, h.score) for h in result.items] == [("signed-in", 0.9), ("freelancer", 0.5)]
    assert all(" › " in passage and "\n" in passage for passage in reranker.passages)


def test_reranker_sees_only_the_top_20(conn):
    many = [chunk(f"c{i}", ["PUBLIC"], f"Κείμενο {i} για τον χρήστη.") for i in range(30)]
    builds.activate(conn, index(conn, many))
    reranker = WordReranker({})

    search(conn, EMBEDDER, reranker, "χρήστη", {"PUBLIC"}, TODAY)

    assert len(reranker.passages) == 20


@pytest.mark.parametrize(("threshold", "outcome"), [("0.99", "insufficient_evidence"), ("-1", "ok")])
def test_below_threshold_is_insufficient_evidence(corpus, monkeypatch, threshold, outcome):
    monkeypatch.setenv("KNOWLEDGE_MIN_SIMILARITY", threshold)

    result = search(corpus, EMBEDDER, None, "κάτι άσχετο", visible_audiences(None), TODAY)

    assert result.outcome == outcome
    assert bool(result.items) == (outcome == "ok")


@pytest.mark.parametrize(("threshold", "outcome"), [("0.6", "insufficient_evidence"), ("0.5", "ok")])
def test_below_rerank_threshold_is_insufficient_evidence(corpus, monkeypatch, threshold, outcome):
    monkeypatch.setenv("KNOWLEDGE_MIN_RERANK_SCORE", threshold)
    # The similarity threshold belongs to searches without a reranker.
    monkeypatch.setenv("KNOWLEDGE_MIN_SIMILARITY", "0.99")
    reranker = WordReranker({"κωδικό": 0.5})

    result = search(corpus, EMBEDDER, reranker, "χρήστη", visible_audiences("CLIENT"), TODAY)

    assert result.outcome == outcome
    assert bool(result.items) == (outcome == "ok")


def test_a_named_clause_is_evidence_whatever_its_similarity(corpus, monkeypatch):
    monkeypatch.setenv("KNOWLEDGE_MIN_SIMILARITY", "0.99")

    result = search(corpus, EMBEDDER, None, "REV-3.2", visible_audiences(None), TODAY)

    assert result.outcome == "ok"
    assert "REV-3.2" in {hit.clause_id for hit in result.items}


def test_vectors_are_compared_by_cosine_distance(corpus):
    target = next(c for c in CORPUS if c.ref == "client")

    hits = dense(corpus, embed_text(target), visible_audiences("CLIENT"))

    assert hits[0].ref == "client"
    assert hits[0].score == pytest.approx(1.0)
    assert np.all(np.diff([hit.score for hit in hits]) <= 0)


def capability(ref, audiences):
    return replace(
        chunk(ref, audiences, "Πάτησε «Έγκριση»."), kind="capability", heading_path=ref, effective_from=date.min
    )


def index_near(conn, query, documents, entries):
    """Index where every catalogue entry is the query's nearest neighbour."""
    near = EMBEDDER.embed([query], "query")[0]
    vectors = np.vstack(
        [EMBEDDER.embed([embed_text(c) for c in documents], "passage"), np.tile(near, (len(entries), 1))]
    )
    build_id = builds.start_build(conn, EMBEDDER.name, EMBEDDER.dimension, "hash")
    builds.add_chunks(conn, build_id, [*documents, *entries], vectors)
    builds.activate(conn, build_id)


QUERY = "Πώς εγκρίνω χρήστη;"
DOCUMENTS = [chunk(f"d{i}", ["PUBLIC"], f"Κείμενο {i}.") for i in range(6)]


@pytest.mark.parametrize("reranker", [None, WordReranker({})], ids=["dense", "reranked"])
def test_catalogue_entries_follow_the_documents(conn, reranker):
    index_near(conn, QUERY, DOCUMENTS, [capability(f"cap{i}", ["PUBLIC"]) for i in range(3)])

    result = search(conn, EMBEDDER, reranker, QUERY, {"PUBLIC"}, TODAY, k=5)

    assert [h.kind for h in result.items] == ["help"] * 5 + ["capability"] * 2
    assert {h.ref for h in result.items[5:]} <= {"cap0", "cap1", "cap2"}


def test_reranker_reads_only_documents(conn):
    index_near(conn, QUERY, DOCUMENTS, [capability("cap", ["PUBLIC"])])
    reranker = WordReranker({})

    search(conn, EMBEDDER, reranker, QUERY, {"PUBLIC"}, TODAY)

    assert len(reranker.passages) == len(DOCUMENTS)


def test_catalogue_entry_of_another_role_is_not_returned(conn):
    index_near(conn, QUERY, DOCUMENTS, [capability("admin.user.approve", ["ADMIN"])])

    result = search(conn, EMBEDDER, None, QUERY, visible_audiences("FREELANCER"), TODAY)

    assert "capability" not in {h.kind for h in result.items}


def test_a_close_catalogue_entry_is_evidence(conn, monkeypatch):
    index_near(conn, QUERY, DOCUMENTS, [capability("cap", ["PUBLIC"])])
    monkeypatch.setenv("KNOWLEDGE_MIN_SIMILARITY", "0.99")

    result = search(conn, EMBEDDER, None, QUERY, {"PUBLIC"}, TODAY)

    assert result.outcome == "ok"


ASKED = "πότε παίρνω τα λεφτά μου"


def with_question(conn, audiences=("PUBLIC",)):
    asked = replace(chunk("asked", list(audiences), "Η καταβολή της αμοιβής."), questions=(ASKED,))
    builds.activate(conn, index(conn, [*CORPUS, asked]))


def test_a_chunk_is_found_by_one_of_its_questions(conn):
    with_question(conn)

    first = dense(conn, ASKED, visible_audiences(None))[0]

    assert (first.ref, first.score) == ("asked", pytest.approx(1.0))


def test_each_chunk_appears_once_whatever_it_is_asked(conn):
    with_question(conn)

    refs = [hit.ref for hit in dense(conn, ASKED, visible_audiences("ADMIN"))]

    assert len(refs) == len(set(refs))


def test_a_question_gives_no_access_to_its_chunk(conn):
    with_question(conn, audiences=("ADMIN",))

    refs = [hit.ref for hit in dense(conn, ASKED, visible_audiences("CLIENT"))]

    assert refs and "asked" not in refs


def test_evidence_is_the_similarity_of_the_texts_alone(conn, monkeypatch):
    with_question(conn)
    monkeypatch.setenv("KNOWLEDGE_MIN_SIMILARITY", "0.9")
    vector = EMBEDDER.embed([ASKED], "query")[0]
    build_id = builds.active_build(conn)[0]

    assert best_similarity(conn, build_id, vector, visible_audiences(None), TODAY) < 0.9
    assert search(conn, EMBEDDER, None, ASKED, visible_audiences(None), TODAY).outcome == ("insufficient_evidence")
