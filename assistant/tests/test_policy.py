from __future__ import annotations

import ast
import os
import re
from pathlib import Path

import pytest

from app.mcp_client import ToolSpec
from app.policy import classified_tools, is_allowed, is_write, tools_for_role
from app.titles import KNOWN_TOOLS

SERVER = Path(
    os.environ.get(
        "ERGOHUB_MCP_SERVER",
        Path(__file__).resolve().parents[3] / "ergohub-mcp" / "src" / "ergohub_mcp" / "server.py",
    )
)

ALL = ["ADMIN", "CLIENT", "FREELANCER"]


def live_tools() -> dict[str, dict]:
    """Tool name -> {roles from the docstring tag, write from the annotation} read from the MCP source."""
    tree = ast.parse(SERVER.read_text("utf-8"))
    out: dict[str, dict] = {}
    for node in ast.walk(tree):
        if not isinstance(node, ast.AsyncFunctionDef):
            continue
        for dec in node.decorator_list:
            if isinstance(dec, ast.Call) and getattr(dec.func, "attr", "") == "tool":
                ann = next((k.value.id for k in dec.keywords if k.arg == "annotations"), "")
                tag = re.match(r"\[([^\]]+)\]", ast.get_docstring(node) or "")
                roles = (
                    ALL
                    if tag and tag.group(1).strip() == "ANY ROLE"
                    else [r.strip() for r in (tag.group(1) if tag else "").split(",")]
                )
                out[node.name] = {"roles": sorted(roles), "write": ann != "READ"}
    return out


@pytest.mark.skipif(not SERVER.exists(), reason="ergohub-mcp checkout not found (set ERGOHUB_MCP_SERVER)")
def test_every_live_mcp_tool_is_classified():
    live = live_tools()
    assert len(live) >= 27
    policy = classified_tools()
    assert set(live) - set(policy) == set(), "new MCP tool without an entry in tool_policy.json"
    assert set(policy) - set(live) == set(), "tool_policy.json lists a tool the MCP no longer has"
    for name, info in live.items():
        assert sorted(policy[name]["roles"]) == info["roles"], name
        assert policy[name]["write"] is info["write"], name


def test_policy_and_titles_cover_the_same_tools():
    assert set(classified_tools()) == set(KNOWN_TOOLS)


def specs() -> list[ToolSpec]:
    return [ToolSpec(n, "", {"type": "object"}) for n in classified_tools()] + [ToolSpec("future_tool", "", {})]


@pytest.mark.parametrize(
    ("role", "must_have", "must_not_have"),
    [
        (
            "ADMIN",
            {"admin_overview", "set_user_approval", "complete_project", "whoami"},
            {"post_project", "apply_to_project", "send_project_message"},
        ),
        (
            "CLIENT",
            {"my_projects", "decide_application", "send_project_message", "complete_project"},
            {"admin_overview", "apply_to_project"},
        ),
        (
            "FREELANCER",
            {"find_open_projects", "apply_to_project", "complete_project"},
            {"decide_application", "set_user_approval", "post_project"},
        ),
    ],
)
def test_tools_for_role_exposes_only_allowed(role, must_have, must_not_have):
    names = {t.name for t in tools_for_role(role, specs())}
    assert must_have <= names
    assert not (must_not_have & names)
    assert "future_tool" not in names  # unclassified tools are never exposed
    assert names == {n for n, p in classified_tools().items() if role in p["roles"]}


@pytest.mark.parametrize("role", ["", "ROLE_ADMIN", "GUEST", "admin"])
def test_unknown_role_gets_no_tools(role):
    assert tools_for_role(role, specs()) == []
    assert not is_allowed("whoami", role)


def test_write_classification():
    assert is_write("decide_application") and is_write("send_project_message")
    assert not is_write("my_projects")
    assert is_write("future_tool")  # unknown counts as write
    assert sum(is_write(t) for t in classified_tools()) == 10
