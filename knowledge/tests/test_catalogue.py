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

FIXTURES = Path(__file__).parent / "fixtures" / "capabilities"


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
    repo = Path(__file__).resolve().parents[2]

    exclusions = load_exclusions(repo / "docs" / "capabilities" / "exclusions.yml")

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
