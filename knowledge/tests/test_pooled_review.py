"""The pooled review sheet: what the search returned in its first five that the labels lack."""

from corpus.catalogue import REPO
from eval.compare_models import AS_OF, corpus_items
from eval.pooled_review import pooled, sheet


def detail(**overrides) -> dict:
    data = {
        "id": "dev-001",
        "role": "CLIENT",
        "question": "Σβήνεται μια αξιολόγηση;",
        "expected": ["REV-1.5"],
        "results": ["REV-1.5", "REV-1.4", None, "H-CLI-REV-1", "REV-1.1", "REV-1.2"],
    }
    data.update(overrides)
    return data


def test_pools_only_unlabelled_ids_of_the_first_five():
    assert pooled(detail()) == ["REV-1.4", "H-CLI-REV-1", "REV-1.1"]


def test_sheet_lists_each_candidate_with_its_heading_and_skips_covered_questions():
    covered = detail(id="dev-002", question="Καλυμμένη;", results=["REV-1.5"])

    text = sheet([detail(), covered], {"REV-1.4": "Διόρθωση"})

    assert "## dev-001 (CLIENT)" in text
    assert "- [ ] REV-1.4 Διόρθωση" in text
    assert "Σημειωμένα: REV-1.5" in text
    assert "dev-002" not in text


def test_every_policy_has_exactly_one_version_on_the_measuring_day():
    """The measuring day is frozen; versions published later are not measured, but none may be ambiguous."""
    in_force: dict[str, int] = {}
    for item in corpus_items(REPO / "docs"):
        starts = item.effective_from is not None and item.effective_from <= AS_OF
        if item.kind == "policy" and starts and (item.effective_to is None or item.effective_to > AS_OF):
            slug = item.ref.split("/")[0]
            in_force[slug] = in_force.get(slug, 0) + 1

    assert in_force and set(in_force.values()) == {1}
