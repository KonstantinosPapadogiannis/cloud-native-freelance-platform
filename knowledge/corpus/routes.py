"""UI routes of the frontend, read from ``App.tsx`` and the role route files."""

import re
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

ANONYMOUS = "ANONYMOUS"
FILE_ROLES = {
    "ClientRoutes": {"CLIENT"},
    "FreelancerRoutes": {"FREELANCER"},
    "AdminRoutes": {"ADMIN"},
    "AccountRoutes": {"CLIENT", "FREELANCER", "ADMIN"},
}

JSX_COMMENT = re.compile(r"\{\s*/\*.*?\*/\s*\}", re.DOTALL)
ROUTE_TAG = re.compile(r"<Route(?![\w])")
PATH = re.compile(r"""\spath=(?:"([^"]*)"|'([^']*)'|(\{))""")


@dataclass
class RouteInfo:
    path: str
    roles: set[str]


def extract_routes(app: Path, route_files: list[Path]) -> list[RouteInfo]:
    """Every page route: those of ``app``, then those of each mounted route file.

    Wildcard and redirect (``Navigate``) routes are not pages and are left out. Anything this
    reader cannot resolve raises ``ValueError``, so that no route goes missing silently.
    """
    files = {file.stem: file for file in route_files}
    mounts: dict[str, str] = {}
    found: list[RouteInfo] = []
    for path, tag in _path_routes(app):
        if path.endswith("/*"):
            components = [name for name in files if re.search(rf"<{name}\b", tag)]
            if len(components) != 1:
                raise ValueError(f"{app.name}: no route file for mount {path}")
            mounts[components[0]] = path.removesuffix("/*")
        elif _is_page(path, tag):
            found.append(RouteInfo(path, {ANONYMOUS}))
    for name, file in files.items():
        if name not in mounts or name not in FILE_ROLES:
            raise ValueError(f"{name}: not mounted in {app.name} or without known roles")
        for path, tag in _path_routes(file):
            if _is_page(path, tag):
                full = f"{mounts[name]}/{path.lstrip('/')}"
                found.append(RouteInfo(full, set(FILE_ROLES[name])))
    return found


def _is_page(path: str, tag: str) -> bool:
    return "*" not in path and not re.search(r"element=\{\s*<Navigate\b", tag)


def _path_routes(file: Path) -> Iterator[tuple[str, str]]:
    """``(path, opening tag)`` of every ``<Route>`` that has a path."""
    source = JSX_COMMENT.sub("", file.read_text(encoding="utf-8"))
    for match in ROUTE_TAG.finditer(source):
        tag = _opening_tag(source, match.start())
        path = PATH.search(_top_level(tag))
        if path is None:
            continue
        if path.group(3):
            raise ValueError(f"{file.name}: route path must be a string literal: {tag}")
        value = path.group(1) if path.group(1) is not None else path.group(2)
        if not tag.endswith("/>"):
            raise ValueError(f"{file.name}: nested routes under {value} are not supported")
        yield value, tag


def _opening_tag(source: str, start: int) -> str:
    """The tag from ``<`` to its closing ``>``, skipping the ``>`` inside ``{…}``."""
    depth = 0
    for index in range(start, len(source)):
        char = source[index]
        if char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
        elif char == ">" and depth == 0:
            return source[start : index + 1]
    raise ValueError(f"unclosed tag: {source[start : start + 80]}")


def _top_level(tag: str) -> str:
    """The tag without the contents of its ``{…}`` expressions."""
    kept = []
    depth = 0
    for char in tag:
        if char == "}":
            depth -= 1
        if depth == 0:
            kept.append(char)
        if char == "{":
            depth += 1
    return "".join(kept)
