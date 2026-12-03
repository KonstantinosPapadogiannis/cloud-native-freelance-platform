from pathlib import Path

import pytest
import yaml

from corpus.catalogue import (
    CatalogueError,
    Entry,
    load_catalogue,
    load_exclusions,
    visible_audiences,
)
from corpus.policies import parse_policy

FIXTURES = Path(__file__).parent / "fixtures" / "capabilities"
REPO = Path(__file__).resolve().parents[2]
# Operational actions that no policy governs; every addition needs the owner's approval.
UNCITED_BY_DESIGN = {
    "admin.knowledge.reindex": "technical maintenance of the help index, no user-facing rule",
}


def entry(**overrides):
    data = {
        "id": "client.project.post",
        "roles": ["CLIENT"],
        "title": "Δημοσίευση project",
        "route": "/client/projects/new",
        "steps": ["Πάτησε «Νέο project»"],
        "preconditions": [],
        "endpoint": "POST /api/project/post",
        "mcp_tool": "post_project",
        "clauses": [],
    }
    data.update(overrides)
    return data


def write(path: Path, content) -> None:
    path.write_text(yaml.safe_dump(content, allow_unicode=True), encoding="utf-8")


def test_loads_entries_from_every_role_file():
    entries = load_catalogue(FIXTURES)

    assert [e.id for e in entries] == ["client.project.post", "public.account.register"]
    assert entries[0] == Entry(
        id="client.project.post",
        roles=["CLIENT"],
        title="Δημοσίευση project",
        route="/client/projects/new",
        steps=["Πάτησε «Νέο project»", "Συμπλήρωσε τίτλο, περιγραφή, budget και προθεσμία"],
        preconditions=["ACCOUNT_PENDING"],
        endpoint="POST /api/project/post",
        mcp_tool="post_project",
        clauses=[],
    )
    assert entries[1].mcp_tool is None


def test_audiences_and_exclusions_files_are_not_entries(tmp_path):
    write(tmp_path / "client.yml", [entry()])
    write(tmp_path / "exclusions.yml", [{"key": "route:/dev/ui", "reason": "development page"}])

    assert [e.id for e in load_catalogue(tmp_path)] == ["client.project.post"]


def test_duplicate_ids_rejected(tmp_path):
    write(tmp_path / "client.yml", [entry()])
    write(tmp_path / "common.yml", [entry()])

    with pytest.raises(CatalogueError, match=r"common\.yml.*duplicate id client\.project\.post"):
        load_catalogue(tmp_path)


@pytest.mark.parametrize("roles", [["MANAGER"], []])
def test_unknown_role_rejected(tmp_path, roles):
    write(tmp_path / "client.yml", [entry(roles=roles)])

    with pytest.raises(CatalogueError, match=r"client\.project\.post.*role"):
        load_catalogue(tmp_path)


def test_precondition_must_be_error_code(tmp_path):
    write(tmp_path / "client.yml", [entry(preconditions=["ACCOUNT_PENDING", "NOT_A_CODE"])])

    with pytest.raises(CatalogueError, match="NOT_A_CODE"):
        load_catalogue(tmp_path)


@pytest.mark.parametrize(
    "broken",
    [
        {k: v for k, v in entry().items() if k != "preconditions"},
        entry(mcptool="post_project"),
        entry(title=None),
        entry(steps="Πάτησε «Νέο project»"),
    ],
    ids=["missing field", "unknown field", "empty title", "steps not a list"],
)
def test_malformed_entry_rejected(tmp_path, broken):
    write(tmp_path / "client.yml", [broken])

    with pytest.raises(CatalogueError, match=r"client\.yml"):
        load_catalogue(tmp_path)


def test_exclusions_map_key_to_reason(tmp_path):
    path = tmp_path / "exclusions.yml"
    write(path, [{"key": "route:/dev/ui", "reason": "development page, never in production"}])

    assert load_exclusions(path) == {"route:/dev/ui": "development page, never in production"}


@pytest.mark.parametrize(
    "items",
    [
        [{"key": "page:/dev/ui", "reason": "x"}],
        [{"key": "route:/dev/ui", "reason": " "}],
        [{"key": "route:/dev/ui", "reason": "x"}, {"key": "route:/dev/ui", "reason": "y"}],
    ],
    ids=["unknown prefix", "no reason", "duplicate key"],
)
def test_bad_exclusion_rejected(tmp_path, items):
    path = tmp_path / "exclusions.yml"
    write(path, items)

    with pytest.raises(CatalogueError, match=r"exclusions\.yml"):
        load_exclusions(path)


def test_repository_exclusions_file_loads():
    exclusions = load_exclusions(REPO / "docs" / "capabilities" / "exclusions.yml")

    assert "route:/dev/ui" in exclusions


@pytest.mark.parametrize(
    "role, expected",
    [
        (None, {"PUBLIC"}),
        ("CLIENT", {"PUBLIC", "SIGNED_IN", "CLIENT"}),
        ("FREELANCER", {"PUBLIC", "SIGNED_IN", "FREELANCER"}),
        ("ADMIN", {"PUBLIC", "SIGNED_IN", "ADMIN"}),
    ],
)
def test_visible_audiences(role, expected):
    assert visible_audiences(role) == expected


def test_visible_audiences_rejects_unknown_role():
    with pytest.raises(CatalogueError, match="MANAGER"):
        visible_audiences("MANAGER")


def test_entries_with_preconditions_cite_a_clause():
    entries = load_catalogue(REPO / "docs" / "capabilities")

    uncited = {e.id for e in entries if e.preconditions and not e.clauses}

    # Equality, so that an exemption that is no longer needed fails too.
    assert uncited == set(UNCITED_BY_DESIGN)


def test_cited_clauses_exist_in_published_policies():
    policies = [parse_policy(path) for path in (REPO / "docs" / "policies").glob("*/*.md")]
    published = {c.id for p in policies if p.meta["status"] == "published" for c in p.clauses}
    entries = load_catalogue(REPO / "docs" / "capabilities")

    cited = {(e.id, clause) for e in entries for clause in e.clauses}

    assert cited, "no entry cites a clause"
    assert sorted(pair for pair in cited if pair[1] not in published) == []


def test_availability_actions_match_the_catalogue_and_cite_readable_clauses():
    entries = {e.id: e for e in load_catalogue(REPO / "docs" / "capabilities")}
    policies = [parse_policy(path) for path in (REPO / "docs" / "policies").glob("*/*.md")]
    audience_of = {
        c.id: set(p.meta["audiences"]) for p in policies if p.meta["status"] == "published" for c in p.clauses
    }
    actions = yaml.safe_load((REPO / "docs" / "capabilities" / "availability.yml").read_text(encoding="utf-8"))

    assert actions
    for action in actions:
        entry = entries[action["id"]]
        assert action["roles"] == list(entry.roles), action["id"]
        assert set(action["reasons"]) <= set(entry.preconditions), action["id"]
        cited = list(action["clauses"])
        for reason in action["reasons"].values():
            assert reason["next_step"].strip()
            cited += reason["clauses"]
        for role in action["roles"]:
            for clause in cited:
                assert audience_of[clause] & visible_audiences(role), (action["id"], clause)
