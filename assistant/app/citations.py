"""The clauses an answer relies on, built only from what the tools returned in the same turn.

The model cites by writing a section number («REV-1.1») in its answer. A number becomes a citation
card only when a rule tool (search_knowledge, get_policy) returned that clause in this turn; a number
the model made up, or remembered from elsewhere, is dropped and counted. Nothing here trusts model
text for a slug, a version or a title: those come from the tool results.
"""

from __future__ import annotations

import re
from typing import Any

# the sentence the system prompt asks for when the texts do not answer
NONE_FOUND = "Δεν το βρήκα στα κείμενα του ErgoHub."
NONE_FOUND_EN = "I couldn't find it in the ErgoHub texts."
RULE_TOOLS = frozenset({"search_knowledge", "get_policy"})

# A help text is addressed as H-CLI-PRJ-1: it has to be read as one id, or its tail (PRJ-1) would pass for a policy clause.
_HELP_ID = r"\bH(?:-[A-Z][A-Z0-9]{1,7})+-\d+(?:\.\d+)*\b"
_CLAUSE_ID = re.compile(rf"{_HELP_ID}|\b[A-Z][A-Z0-9]{{1,7}}-\d+(?:\.\d+)*\b")
_HELP_SOURCE = re.compile(r'source="knowledge:help/(' + _HELP_ID[2:-2] + r')"')
_TAG = re.compile(r"</?\s*untrusted(?:_data)?\b", re.IGNORECASE)
_MAX_TITLE = 160


def _text(value: Any) -> str | None:
    return value.strip()[:_MAX_TITLE] if isinstance(value, str) and value.strip() else None


def _version(value: Any) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and value > 0 else None


class Citations:
    """Collects returned clauses and the answer text of one turn; builds the `citations` event at the end."""

    def __init__(self) -> None:
        self._returned: dict[str, dict[str, Any]] = {}  # clause id -> first returned address
        self._help: set[str] = set()  # help ids the tools returned
        self._text: list[str] = []
        self.used_rule_tool = False
        self.leaked = 0

    def add_text(self, delta: str) -> None:
        self._text.append(delta)
        self.leaked += len(_TAG.findall(delta))

    def observe(self, tool: str, structured: Any) -> None:
        """Remember the clauses a rule tool returned. Anything not shaped like a policy clause is ignored."""
        if tool not in RULE_TOOLS or not isinstance(structured, dict):
            return
        self.used_rule_tool = True
        slug, version = _text(structured.get("slug")), _version(structured.get("version"))
        for clause in structured.get("clauses") or []:  # get_policy
            if isinstance(clause, dict):
                self._remember(slug, version, clause.get("id"), clause.get("title"))
        for hit in structured.get("results") or []:  # search_knowledge
            if isinstance(hit, dict) and hit.get("kind") == "help" and isinstance(hit.get("text"), str):
                self._help.update(m.upper() for m in _HELP_SOURCE.findall(hit["text"]))
            if isinstance(hit, dict) and hit.get("kind") == "policy":
                self._remember(_text(hit.get("slug")), _version(hit.get("version")), hit.get("section"), hit.get("title"))

    def _remember(self, slug: str | None, version: int | None, clause: Any, title: Any) -> None:
        cid = _text(clause)
        if not slug or version is None or not cid or not re.fullmatch(r"[a-z0-9-]{1,80}", slug):
            return
        self._returned.setdefault(
            cid.upper(), {"slug": slug, "version": version, "clauseId": cid, "title": _text(title) or cid}
        )

    def data(self) -> dict[str, Any] | None:
        """None when the turn had nothing to do with rules; otherwise the cards, the count of dropped
        ids and whether the answer states a rule without a citation or the none-found sentence."""
        answer = "".join(self._text)
        found = list(dict.fromkeys(m.upper() for m in _CLAUSE_ID.findall(answer)))
        mentioned = [cid for cid in found if not cid.startswith("H-")]
        helps = [cid for cid in found if cid.startswith("H-")]
        items = [
            {**self._returned[cid], "url": _url(self._returned[cid])} for cid in mentioned if cid in self._returned
        ]
        dropped = sum(1 for cid in mentioned if cid not in self._returned)
        found = mentioned + helps
        if not self.used_rule_tool and not found:
            return None
        said_none = NONE_FOUND in answer or NONE_FOUND_EN in answer
        uncited = self.used_rule_tool and not items and not said_none and bool(answer.strip())
        return {
            "items": items,
            "dropped": dropped,
            "uncited": uncited,
            # additive counts; `dropped` stays the number of unknown policy clauses only
            "policyCited": len(items),
            "helpReferenced": sum(1 for cid in helps if cid in self._help),
            "unknownPolicy": dropped,
            "unknownHelp": sum(1 for cid in helps if cid not in self._help),
        }


def _url(c: dict[str, Any]) -> str:
    return f"/policies/{c['slug']}/v/{c['version']}#{c['clauseId']}"
