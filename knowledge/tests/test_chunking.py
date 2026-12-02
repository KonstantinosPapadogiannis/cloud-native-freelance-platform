import hashlib
from dataclasses import replace
from datetime import date

import pytest

from app.chunking import Chunk, chunk_capability, chunk_help, chunk_policy, embed_text, section_hash, split_long
from corpus.catalogue import Entry

POLICY = """Σύνοψη της πολιτικής, πριν από τους όρους.

## Ποιος αξιολογεί

### REV-3.1 Ποιος μπορεί να αξιολογήσει
<!-- tag: enforced; enforced-by: src/Review.java#create -->
Αξιολογεί όποιος συμμετείχε στο project.

## Πότε

### REV-3.2 Πότε γίνεται η αξιολόγηση
<!-- tag: obligation -->
Η αξιολόγηση γίνεται μετά την ολοκλήρωση.

Γίνεται μία φορά.
"""

HELP = """---
id: account-security
title: Ασφάλεια λογαριασμού
audiences: [SIGNED_IN]
---

# Ασφάλεια λογαριασμού

## H-ACC-SEC-1 Αλλαγή κωδικού

Συμπλήρωσε τον τρέχοντα και τον νέο κωδικό.

## H-ACC-SEC-2 Passkeys

Πρόσθεσε passkey από τη συσκευή σου.

### Αφαίρεση

Κάθε passkey αφαιρείται ξεχωριστά.
"""


def policy_meta(**changes):
    meta = {
        "ref": "reviews/1",
        "title": "Αξιολογήσεις",
        "url": "/policies/reviews/v/1",
        "audiences": ["PUBLIC"],
        "effective_from": date(2026, 12, 1),
        "effective_to": date(2027, 3, 1),
    }
    return meta | changes


def help_meta():
    return {
        "ref": "account-security",
        "title": "Ασφάλεια λογαριασμού",
        "url": "/account/security",
        "audiences": ["SIGNED_IN"],
        "effective_from": date(2026, 12, 1),
    }


def words(text):
    return len(text.split())


def long_chunk(body):
    return Chunk(
        kind="policy",
        ref="reviews/1",
        clause_id="REV-3.2",
        heading_path="Αξιολογήσεις › REV-3.2 Πότε",
        title="Αξιολογήσεις",
        url="/policies/reviews/v/1#REV-3.2",
        audiences=["PUBLIC"],
        effective_from=date(2026, 12, 1),
        effective_to=None,
        body=body,
    )


def test_policy_gives_one_chunk_per_clause_with_heading_path():
    chunks = chunk_policy(POLICY, policy_meta())

    assert [c.clause_id for c in chunks] == ["REV-3.1", "REV-3.2"]
    assert chunks[1] == Chunk(
        kind="policy",
        ref="reviews/1",
        clause_id="REV-3.2",
        heading_path="Αξιολογήσεις › REV-3.2 Πότε γίνεται η αξιολόγηση",
        title="Αξιολογήσεις",
        url="/policies/reviews/v/1#REV-3.2",
        audiences=["PUBLIC"],
        effective_from=date(2026, 12, 1),
        effective_to=date(2027, 3, 1),
        body="Η αξιολόγηση γίνεται μετά την ολοκλήρωση.\n\nΓίνεται μία φορά.",
    )


def test_markers_and_section_headings_are_absent_from_bodies():
    bodies = [c.body for c in chunk_policy(POLICY, policy_meta())]

    assert bodies[0] == "Αξιολογεί όποιος συμμετείχε στο project."
    assert not any("<!--" in body or "tag:" in body for body in bodies)


def test_policy_heading_without_clause_id_is_refused():
    with pytest.raises(ValueError, match="Πότε"):
        chunk_policy("### Πότε γίνεται\nΚείμενο.\n", policy_meta())


def test_help_gives_one_chunk_per_section_with_its_audiences():
    chunks = chunk_help(HELP, help_meta())

    assert [(c.kind, c.ref, c.clause_id, c.audiences) for c in chunks] == [
        ("help", "account-security", "H-ACC-SEC-1", ["SIGNED_IN"]),
        ("help", "account-security", "H-ACC-SEC-2", ["SIGNED_IN"]),
    ]
    assert chunks[0].heading_path == "Ασφάλεια λογαριασμού › Αλλαγή κωδικού"
    assert chunks[0].url == "/account/security"
    assert chunks[0].effective_to is None
    assert chunks[1].body == (
        "Πρόσθεσε passkey από τη συσκευή σου.\n\n### Αφαίρεση\n\nΚάθε passkey αφαιρείται ξεχωριστά."
    )


@pytest.mark.parametrize(
    "markdown",
    [
        "Εισαγωγή εκτός ενότητας.\n\n## H-ACC-SEC-1 Κωδικός\nΚείμενο.\n",
        "## H-ACC-SEC-1 Κωδικός\nΚείμενο.\n\n## Passkeys\nΚείμενο.\n",
    ],
)
def test_help_text_that_no_section_would_carry_is_refused(markdown):
    with pytest.raises(ValueError):
        chunk_help(markdown, help_meta())


@pytest.mark.parametrize(
    ("roles", "audiences"),
    [
        (["CLIENT"], ["CLIENT"]),
        (["CLIENT", "FREELANCER"], ["CLIENT", "FREELANCER"]),
        (["ANONYMOUS", "CLIENT"], ["PUBLIC"]),
    ],
)
def test_capability_chunk_is_visible_to_its_roles_and_holds_no_internals(roles, audiences):
    entry = Entry(
        id="client.project.post",
        roles=roles,
        title="Δημοσίευση νέου project",
        route="/client/projects",
        steps=["Πάτησε «Νέο project»", "Πάτησε «Δημοσίευση»"],
        preconditions=["ACCOUNT_PENDING"],
        endpoint="POST /api/project/post",
        mcp_tool="post_project",
        clauses=[],
    )

    chunk = chunk_capability(entry, "/help")

    assert chunk == Chunk(
        kind="capability",
        ref="client.project.post",
        clause_id=None,
        heading_path="Δημοσίευση νέου project",
        title="Δημοσίευση νέου project",
        url="/help",
        audiences=audiences,
        effective_from=date.min,
        effective_to=None,
        body="Πάτησε «Νέο project»\nΠάτησε «Δημοσίευση»",
    )


def test_embed_text_prefixes_the_heading_path():
    assert embed_text(long_chunk("Σώμα.")) == "Αξιολογήσεις › REV-3.2 Πότε\nΣώμα."


def test_short_chunk_is_not_split():
    chunk = long_chunk("ένα δύο\n\nτρία")

    assert split_long(chunk, 100, words) == [chunk]


def test_long_clause_splits_on_paragraphs_and_keeps_heading_path():
    chunk = long_chunk("α1 α2 α3\n\nβ1 β2 β3\n\nγ1 γ2 γ3")
    # The heading path alone is 4 words, so two paragraphs fit in 10 and three do not.
    parts = split_long(chunk, 10, words)

    assert [p.body for p in parts] == ["α1 α2 α3\n\nβ1 β2 β3", "γ1 γ2 γ3"]
    assert {(p.heading_path, p.clause_id, p.url) for p in parts} == {(chunk.heading_path, chunk.clause_id, chunk.url)}
    assert all(words(embed_text(p)) <= 10 for p in parts)


def test_paragraph_over_the_limit_stays_whole():
    chunk = long_chunk("α1\n\nβ1 β2 β3 β4 β5 β6 β7 β8\n\nγ1")

    assert [p.body for p in split_long(chunk, 8, words)] == ["α1", "β1 β2 β3 β4 β5 β6 β7 β8", "γ1"]


def section(body):
    return chunk_capability(
        Entry(
            id="x.y",
            roles=["CLIENT"],
            title="Επικοινωνία",
            steps=[body],
            route=None,
            preconditions=[],
            endpoint=None,
            mcp_tool=None,
            clauses=[],
        ),
        "/",
    )


def test_section_hash_covers_the_heading_and_the_body():
    chunk = section("Στείλε μήνυμα.")
    expected = hashlib.sha256("Επικοινωνία\nΣτείλε μήνυμα.".encode()).hexdigest()[:16]

    assert section_hash(chunk) == expected
    assert section_hash(replace(chunk, body="Στείλε email.")) != expected


def test_section_hash_ignores_which_contact_address_was_filled_in():
    default = section("Γράψε στο contact@ergohub.local.")
    configured = section("Γράψε στο help.desk+gr@mail.example.org.")

    assert section_hash(configured) == section_hash(default)
    assert section_hash(default) == hashlib.sha256(embed_text(default).encode()).hexdigest()[:16]
