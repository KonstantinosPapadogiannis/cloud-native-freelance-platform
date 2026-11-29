"""UI labels: the string literals of ``el.ts`` and the «…» quotes of the corpus texts."""

import re
from pathlib import Path

# Comments are matched first, so that quotes inside them do not open a string. Regular
# expression literals are not recognised; ``el.ts`` holds copy, not code.
TOKEN = re.compile(
    r"""(?P<comment>//[^\n]*|/\*.*?\*/)
      | (?P<string>'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")
      | (?P<other>[`{}])""",
    re.DOTALL | re.VERBOSE,
)
TEMPLATE_PART = re.compile(r"(?:\\.|\$(?!\{)|[^`\\$])*(?P<end>`|\$\{)", re.DOTALL)
ESCAPES = {"n": "\n", "t": "\t"}


def ui_labels(el_ts: Path) -> set[str]:
    """Every string literal value; templates with ``${`` and the literals inside them are skipped."""
    source = el_ts.read_text(encoding="utf-8")
    labels: set[str] = set()
    _scan_code(source, 0, labels)
    return labels


def quoted_labels(text: str) -> list[str]:
    return re.findall(r"«([^«»]*)»", text)


def _scan_code(source: str, position: int, labels: set[str] | None) -> int:
    """Read code up to the unmatched ``}`` or the end; return the position after it.

    ``labels`` is ``None`` inside an interpolation, where nothing is collected.
    """
    depth = 0
    while match := TOKEN.search(source, position):
        position = match.end()
        if match["string"] and labels is not None:
            labels.add(_unescape(match["string"][1:-1]))
        elif match["other"] == "`":
            position = _scan_template(source, position, labels)
        elif match["other"] == "{":
            depth += 1
        elif match["other"] == "}":
            if depth == 0:
                return position
            depth -= 1
    return len(source)


def _scan_template(source: str, position: int, labels: set[str] | None) -> int:
    start = position
    interpolated = False
    while match := TEMPLATE_PART.match(source, position):
        if match["end"] == "`":
            if labels is not None and not interpolated:
                labels.add(_unescape(source[start : match.end() - 1]))
            return match.end()
        interpolated = True
        position = _scan_code(source, match.end(), None)
    raise ValueError(f"unclosed template literal: {source[start : start + 80]}")


def _unescape(value: str) -> str:
    return re.sub(r"\\(.)", lambda m: ESCAPES.get(m[1], m[1]), value, flags=re.DOTALL)
