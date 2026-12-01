import hashlib
import json
from pathlib import Path

from corpus.policies import check_corpus, parse_policy


def front(version=1, status="published", extra=""):
    return f"""---
slug: reviews
title: Reviews
version: {version}
status: {status}
effective_from: 2026-12-01
audiences: [PUBLIC]
legal_review: pending
change_summary: first
---
{extra}"""


def clause(id="REV-1.1", tag="commitment", by=""):
    return f"### {id} Title\n<!-- tag: {tag}{by} -->\nBody text.\n\n"


def write(root: Path, version: int, body: str, status="published", lock=True, extra=""):
    path = root / "docs/policies/reviews" / f"{version}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(front(version, status, extra) + body, encoding="utf-8")
    if lock:
        lock_file = root / "docs/policies/policies.lock"
        data = json.loads(lock_file.read_text()) if lock_file.exists() else {}
        data[f"reviews/{version}"] = hashlib.sha256(path.read_bytes()).hexdigest()
        lock_file.write_text(json.dumps(data))
    return path


def test_valid_corpus_passes(tmp_path):
    write(tmp_path, 1, clause())
    assert check_corpus(tmp_path, public_deploy=False) == []


def test_parse_policy_reads_meta_and_clauses(tmp_path):
    (tmp_path / "src").mkdir()
    (tmp_path / "src/A.java").write_text("void check() {}")
    path = write(tmp_path, 1, clause("REV-3.2", "enforced", "; enforced-by: src/A.java#check"))
    policy = parse_policy(path)
    assert policy.meta["version"] == 1 and policy.meta["slug"] == "reviews"
    c = policy.clauses[0]
    assert (c.id, c.title, c.tag, c.enforced_by) == ("REV-3.2", "Title", "enforced", "src/A.java#check")
    assert "Body text." in c.body


def test_published_hash_must_match_lock(tmp_path):
    path = write(tmp_path, 1, clause())
    path.write_text(path.read_text() + "edited\n", encoding="utf-8")
    errors = check_corpus(tmp_path, public_deploy=False)
    assert any("reviews/1.md" in e and "lock" in e for e in errors)


def test_new_published_version_needs_lock_entry(tmp_path):
    write(tmp_path, 1, clause())
    write(tmp_path, 2, clause(), lock=False)
    errors = check_corpus(tmp_path, public_deploy=False)
    assert any("reviews/2.md" in e and "no lock entry" in e for e in errors)


def test_clause_id_never_reused_with_new_meaning(tmp_path):
    write(tmp_path, 1, clause("REV-1.1") + clause("REV-1.2"))
    write(tmp_path, 2, clause("REV-1.1"))
    write(tmp_path, 3, clause("REV-1.1") + clause("REV-1.2"))
    errors = check_corpus(tmp_path, public_deploy=False)
    assert any("REV-1.2" in e and "reused" in e for e in errors)


def test_enforced_clause_reference_exists(tmp_path):
    (tmp_path / "src").mkdir()
    (tmp_path / "src/A.java").write_text("void check() {}")
    write(tmp_path, 1, clause("REV-1.1", "enforced", "; enforced-by: src/A.java#check"))
    assert check_corpus(tmp_path, public_deploy=False) == []

    bad = tmp_path / "bad"
    (bad / "src").mkdir(parents=True)
    (bad / "src/A.java").write_text("void other() {}")
    write(bad, 1, clause("REV-1.1", "enforced", "; enforced-by: src/A.java#check"))
    assert any("check" in e for e in check_corpus(bad, public_deploy=False))

    gone = tmp_path / "gone"
    write(gone, 1, clause("REV-1.1", "enforced", "; enforced-by: src/Missing.java#check"))
    assert any("Missing.java" in e for e in check_corpus(gone, public_deploy=False))

    none = tmp_path / "none"
    write(none, 1, clause("REV-1.1", "enforced"))
    assert any("enforced-by" in e for e in check_corpus(none, public_deploy=False))


def test_placeholders_fail_only_for_public_deploy(tmp_path):
    write(tmp_path, 1, clause(), extra="Operator {{OPERATOR_LEGAL_NAME}}\n")
    assert check_corpus(tmp_path, public_deploy=False) == []
    errors = check_corpus(tmp_path, public_deploy=True)
    assert any("OPERATOR_LEGAL_NAME" in e for e in errors)


def test_contact_address_is_filled_from_configuration_not_a_missing_value(tmp_path):
    write(tmp_path, 1, clause(), extra="Contact {{CONTACT_EMAIL}}\n")
    assert check_corpus(tmp_path, public_deploy=True) == []


def test_draft_skips_lock(tmp_path):
    write(tmp_path, 1, clause(), status="draft", lock=False)
    assert check_corpus(tmp_path, public_deploy=False) == []
    # a draft with a placeholder is fine even for a public deploy: it is never served
    write(tmp_path, 2, clause(), status="draft", lock=False, extra="{{OPERATOR_ADDRESS}}\n")
    assert check_corpus(tmp_path, public_deploy=True) == []


def test_malformed_clause_id_and_tag_are_reported(tmp_path):
    write(tmp_path, 1, clause("rev-1", "whatever"))
    errors = check_corpus(tmp_path, public_deploy=False)
    assert any("rev-1" in e for e in errors) and any("whatever" in e for e in errors)
