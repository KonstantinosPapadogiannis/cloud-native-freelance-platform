"""The catalogue and the help articles against the code: routes, UI labels, tools and wording."""

import importlib.util
import json
import re
import sys
from dataclasses import dataclass, replace
from datetime import date
from pathlib import Path

import pytest
import yaml

from app.chunking import chunk_help
from corpus.catalogue import (
    CAPABILITIES,
    REPO,
    Entry,
    _error_codes,
    load_catalogue,
    load_exclusions,
)
from corpus.labels import quoted_labels, ui_labels
from corpus.routes import extract_routes

FRONTEND = REPO / "frontend" / "src"
APP = FRONTEND / "App.tsx"
EL_TS = FRONTEND / "i18n" / "el.ts"
TOOL_POLICY = REPO / "assistant" / "app" / "tool_policy.json"

HELP = REPO / "docs" / "help"
LANGUAGE = REPO / "assistant" / "app" / "language.py"

EVERY_ROLE = {"CLIENT", "FREELANCER", "ADMIN"}

# folder of a help article → its audience and the roles that read it
FOLDERS = {
    "public": ("PUBLIC", {"ANONYMOUS"}),
    "account": ("SIGNED_IN", EVERY_ROLE),
    "client": ("CLIENT", {"CLIENT"}),
    "freelancer": ("FREELANCER", {"FREELANCER"}),
    "admin": ("ADMIN", {"ADMIN"}),
}
FRONT_MATTER_KEYS = {"id", "title", "audiences", "routes", "actions"}
INTERNALS = re.compile(r"/api/|\bHTTP\b|\bJWT\b|(?i:docker|localhost)")


def routes():
    return extract_routes(APP, sorted(FRONTEND.glob("pages/*/*Routes.tsx")))


def excluded(prefix: str) -> set[str]:
    keys = load_exclusions(CAPABILITIES / "exclusions.yml")
    return {key.removeprefix(prefix) for key in keys if key.startswith(prefix)}


def assert_labels_exist(entries: list[Entry]) -> None:
    labels = ui_labels(EL_TS)
    missing = [
        f"{entry.id}: «{label}»"
        for entry in entries
        for step in entry.steps
        for label in quoted_labels(step)
        if label not in labels
    ]
    assert not missing, "labels not in el.ts:\n" + "\n".join(missing)


def test_account_security_route_found():
    found = {route.path: route.roles for route in routes()}

    assert found["/account/security"] == EVERY_ROLE


def test_role_comes_from_the_route_file_and_top_level_is_anonymous():
    found = {route.path: route.roles for route in routes()}

    assert found["/login"] == {"ANONYMOUS"}
    assert found["/client/projects"] == {"CLIENT"}
    assert found["/freelancer/work"] == {"FREELANCER"}
    assert found["/admin/users"] == {"ADMIN"}


def test_wildcard_redirect_and_mount_routes_skipped(tmp_path):
    app = tmp_path / "App.tsx"
    app.write_text(
        """
        <Routes>
            <Route path="/" element={<Landing />} />
            {/* <Route path="/removed" element={<Removed />} /> */}
            <Route path="/old" element={<Navigate to="/" replace />} />
            <Route path="/client/*" element={<PrivateRoute role="CLIENT"><ClientRoutes /></PrivateRoute>} />
            <Route path="*" element={<NotFound />} />
        </Routes>
        """,
        encoding="utf-8",
    )
    child = tmp_path / "ClientRoutes.tsx"
    child.write_text(
        """
        <Routes>
          <Route element={<RoleShell nav={roleNav.CLIENT} />}>
            <Route path="projects" element={<Projects />} />
            <Route path="*" element={<Navigate to="/client/projects" replace />} />
          </Route>
        </Routes>
        """,
        encoding="utf-8",
    )

    assert [route.path for route in extract_routes(app, [child])] == ["/", "/client/projects"]


def test_route_file_that_is_not_mounted_is_an_error(tmp_path):
    app = tmp_path / "App.tsx"
    app.write_text('<Route path="/" element={<Landing />} />', encoding="utf-8")
    child = tmp_path / "ClientRoutes.tsx"
    child.write_text('<Route path="projects" element={<Projects />} />', encoding="utf-8")

    with pytest.raises(ValueError, match="ClientRoutes"):
        extract_routes(app, [child])


def test_nested_path_routes_are_an_error(tmp_path):
    app = tmp_path / "App.tsx"
    app.write_text(
        '<Route path="/jobs" element={<Jobs />}><Route path="open" element={<Open />} /></Route>',
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="/jobs"):
        extract_routes(app, [])


def test_ui_labels_reads_literals_and_skips_comments_and_interpolations(tmp_path):
    el_ts = tmp_path / "el.ts"
    el_ts.write_text(
        """
        /** Comment with 'not a label'. */
        // "also not"
        export const el = {
          plain: 'Νέο project',
          escaped: 'Το \\'δικό\\' μου',
          double: "Σύνδεση",
          template: `Αποθήκευση`,
          count: (n: number) => `Μενού ${n === 1 ? 'ένα' : `${n} πολλά`} {x}`,
          steps: (n: number) => (n === 1 ? '1 βήμα' : `${n} βήματα`),
          after: 'http://example // όχι σχόλιο',
        };
        """,
        encoding="utf-8",
    )

    assert ui_labels(el_ts) == {
        "Νέο project",
        "Το 'δικό' μου",
        "Σύνδεση",
        "Αποθήκευση",
        "1 βήμα",
        "http://example // όχι σχόλιο",
    }


def test_quoted_labels():
    assert quoted_labels("Πάτησε «Νέο project» και μετά «Αποθήκευση».") == [
        "Νέο project",
        "Αποθήκευση",
    ]


def test_renamed_label_fails():
    entry = Entry(
        id="client.project.post",
        roles=["CLIENT"],
        title="Δημοσίευση project",
        route="/client/projects",
        steps=["Πάτησε «Δεν υπάρχει»"],
        preconditions=[],
        endpoint=None,
        mcp_tool=None,
        clauses=[],
    )

    with pytest.raises(AssertionError, match="Δεν υπάρχει"):
        assert_labels_exist([entry])


def test_every_route_catalogued_or_excluded():
    catalogued = {entry.route for entry in load_catalogue(CAPABILITIES)}
    missing = {route.path for route in routes()} - catalogued - excluded("route:")

    assert not missing, f"routes neither catalogued nor excluded: {sorted(missing)}"


def test_every_quoted_label_exists_in_el_ts():
    entries = load_catalogue(CAPABILITIES)

    assert entries, "the catalogue is empty"
    assert_labels_exist(entries)


def test_every_policy_tool_catalogued_or_excluded():
    tools = set(json.loads(TOOL_POLICY.read_text(encoding="utf-8")))
    catalogued = {entry.mcp_tool for entry in load_catalogue(CAPABILITIES)}
    missing = tools - catalogued - excluded("tool:")

    assert not missing, f"tools neither catalogued nor excluded: {sorted(missing)}"


@dataclass(frozen=True)
class Article:
    path: Path
    folder: str
    meta: dict
    body: str


def load_article(path: Path) -> Article:
    _, front, body = re.split(r"(?m)^---\s*$", path.read_text(encoding="utf-8"), maxsplit=2)
    meta = yaml.safe_load(front)
    assert set(meta) == FRONT_MATTER_KEYS, f"{path.name}: front matter keys {sorted(meta)}"
    return Article(path, path.parent.name, meta, body.lstrip())


def help_articles() -> list[Article]:
    articles = [load_article(path) for path in sorted(HELP.rglob("*.md"))]
    assert articles, "there are no help articles"
    return articles


def sections(article: Article):
    """The chunks that get indexed; raises for text that would be left out of the index."""
    meta = {**article.meta, "ref": article.meta["id"], "url": "/", "effective_from": date.min}
    return chunk_help(article.body, meta)


def prose(article: Article) -> str:
    """Everything a reader sees: title, section titles and bodies, without the section ids."""
    return "\n".join(
        [article.meta["title"], *(f"{c.heading_path}\n{c.body}" for c in sections(article))]
    )


def assert_audience_matches_folder(article: Article) -> None:
    assert article.folder in FOLDERS, f"{article.path}: unknown help folder"
    audience = FOLDERS[article.folder][0]
    assert article.meta["audiences"] == [audience], (
        f"{article.folder}/{article.path.name}: audiences must be [{audience}]"
    )


def assert_no_internals(article: Article) -> None:
    text = prose(article)
    codes = sorted(_error_codes())
    found = INTERNALS.findall(text) + [c for c in codes if re.search(rf"\b{c}\b", text)]
    assert not found, f"{article.folder}/{article.path.name}: internals in the text: {found}"


def language_check():
    """The Task 28 checker, loaded by path: both services call their package ``app``."""
    spec = importlib.util.spec_from_file_location("assistant_language", LANGUAGE)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module.language_check


def sample_article(**changes) -> Article:
    article = Article(
        path=HELP / "freelancer" / "sample.md",
        folder="freelancer",
        meta={
            "id": "freelancer-sample",
            "title": "Δείγμα",
            "audiences": ["FREELANCER"],
            "routes": ["/freelancer/work"],
            "actions": [],
        },
        body="# Δείγμα\n\n## H-FRL-SMP-1 Ενότητα\n\nΚείμενο.\n",
    )
    return replace(article, **changes)


def test_every_route_has_help_for_each_role_that_reaches_it():
    covered = {
        (route, role)
        for article in help_articles()
        for route in article.meta["routes"]
        for role in FOLDERS[article.folder][1]
    }
    left_out = excluded("route:")
    missing = sorted(
        f"{route.path} ({role})"
        for route in routes()
        if route.path not in left_out
        for role in route.roles
        if (route.path, role) not in covered
    )

    assert not missing, "routes without help:\n" + "\n".join(missing)


def test_article_audience_matches_its_folder():
    known = {route.path: route.roles for route in routes()}
    ids = []
    for article in help_articles():
        assert_audience_matches_folder(article)
        assert sections(article), f"{article.path.name}: no help section"
        for route in article.meta["routes"]:
            assert known.get(route, set()) & FOLDERS[article.folder][1], (
                f"{article.folder}/{article.path.name}: {route} is not a page of this role"
            )
        ids += [article.meta["id"], *(c.clause_id for c in sections(article))]

    assert len(ids) == len(set(ids)), "duplicate article or section id"
    with pytest.raises(AssertionError, match="audiences must be"):
        assert_audience_matches_folder(
            sample_article(meta={**sample_article().meta, "audiences": ["ADMIN"]})
        )


def test_help_actions_exist_in_catalogue():
    entries = {entry.id: entry for entry in load_catalogue(CAPABILITIES)}
    wrong = [
        f"{article.folder}/{article.path.name}: {action}"
        for article in help_articles()
        for action in article.meta["actions"]
        if action not in entries or not set(entries[action].roles) & FOLDERS[article.folder][1]
    ]

    assert not wrong, "unknown actions or actions of another role:\n" + "\n".join(wrong)


def test_help_labels_exist_in_el_ts():
    labels = ui_labels(EL_TS)
    missing = [
        f"{article.folder}/{article.path.name}: «{label}»"
        for article in help_articles()
        for label in quoted_labels(prose(article))
        if label not in labels
    ]

    assert not missing, "labels not in el.ts:\n" + "\n".join(missing)


def test_help_has_no_internals():
    for article in help_articles():
        assert_no_internals(article)
    for leak in ("Καλεί το /api/user.", "Σφάλμα LAST_SIGN_IN_METHOD.", "Δες το Docker."):
        with pytest.raises(AssertionError, match="internals"):
            assert_no_internals(sample_article(body=f"## H-FRL-SMP-1 Ενότητα\n\n{leak}\n"))


def test_help_latin_words_in_glossary():
    check = language_check()
    issues = [
        f"{article.folder}/{article.path.name}: {issue.kind} {issue.excerpt}"
        for article in help_articles()
        for issue in check(prose(article), "Πώς το κάνω;")
    ]

    assert not issues, "language findings:\n" + "\n".join(issues)
