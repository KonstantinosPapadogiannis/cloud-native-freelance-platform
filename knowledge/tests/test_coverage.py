"""The catalogue against the code: UI routes, quoted UI labels and MCP tools."""

import json

import pytest

from corpus.catalogue import CAPABILITIES, REPO, Entry, load_catalogue, load_exclusions
from corpus.labels import quoted_labels, ui_labels
from corpus.routes import extract_routes

FRONTEND = REPO / "frontend" / "src"
APP = FRONTEND / "App.jsx"
EL_TS = FRONTEND / "i18n" / "el.ts"
TOOL_POLICY = REPO / "assistant" / "app" / "tool_policy.json"

EVERY_ROLE = {"CLIENT", "FREELANCER", "ADMIN"}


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
    app = tmp_path / "App.jsx"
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
    app = tmp_path / "App.jsx"
    app.write_text('<Route path="/" element={<Landing />} />', encoding="utf-8")
    child = tmp_path / "ClientRoutes.tsx"
    child.write_text('<Route path="projects" element={<Projects />} />', encoding="utf-8")

    with pytest.raises(ValueError, match="ClientRoutes"):
        extract_routes(app, [child])


def test_nested_path_routes_are_an_error(tmp_path):
    app = tmp_path / "App.jsx"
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


@pytest.mark.xfail(strict=True, reason="Task 8")
def test_every_route_catalogued_or_excluded():
    catalogued = {entry.route for entry in load_catalogue(CAPABILITIES)}
    missing = {route.path for route in routes()} - catalogued - excluded("route:")

    assert not missing, f"routes neither catalogued nor excluded: {sorted(missing)}"


@pytest.mark.xfail(strict=True, reason="Task 8")
def test_every_quoted_label_exists_in_el_ts():
    # Help articles are added in Task 21.
    entries = load_catalogue(CAPABILITIES)

    assert entries, "the catalogue is empty"
    assert_labels_exist(entries)


@pytest.mark.xfail(strict=True, reason="Task 8")
def test_every_policy_tool_catalogued_or_excluded():
    tools = set(json.loads(TOOL_POLICY.read_text(encoding="utf-8")))
    catalogued = {entry.mcp_tool for entry in load_catalogue(CAPABILITIES)}
    missing = tools - catalogued - excluded("tool:")

    assert not missing, f"tools neither catalogued nor excluded: {sorted(missing)}"
