"""Writes the search questions of every policy and help section, offline, from the texts alone.

    python -m eval.questions --out questions.json

Each document is one call of the ``claude`` command line in an empty directory, without tools, memory
or project instructions, so that nothing but the prompt below reaches the model. The answer passes
mechanical checks or is asked for again; nobody edits it. The file keeps the hash of the text each
question was written from; the knowledge service leaves out the questions of a changed text, and
``drift`` names them for CI.
"""

import argparse
import json
import re
import subprocess
import tempfile
from collections.abc import Callable, Collection, Iterator, Mapping, Sequence
from pathlib import Path

from app.chunking import Chunk, section_hash
from app.ingest import IngestItem, chunk_item
from app.retrieval import ID

PER_SECTION = 5
ATTEMPTS = 3
MODEL = "claude-sonnet-5-5"
GREEK = re.compile(r"[Ͱ-Ͽἀ-῿]")

SYSTEM = """\
You write search questions for the help articles and policy texts of ErgoHub, a Greek platform where \
clients post projects, freelancers apply to them and administrators approve accounts and handle reports. \
The questions are indexed so that a person who asks in their own words, before having read the text, \
finds the section that answers them. Write as those people would type into the platform's assistant: \
natural, everyday Greek. Answer with the JSON object only."""

TASK = """\
For each section below, write 5 questions in Greek that this section answers, as a user of the listed \
roles would type them: everyday words rather than the wording of the text, different from each other, \
some short. Only questions the section really answers. No clause ids.

Make the five differ in what they ask and how: for example a direct question, a personal situation, a \
worry or a problem, whether something is allowed, what happens next. Where the section covers several \
points, spread the questions over them. Each question must be specific enough that this section, rather \
than a neighbouring one, answers it, and must make sense on its own.

Return JSON {{"<section id>": ["question", ...]}} with exactly these ids: {ids}.

Document: {title}
Roles that read it (PUBLIC: everyone, SIGNED_IN: every signed-in user): {audiences}
"""


def documents(items: Sequence[IngestItem]) -> Iterator[tuple[IngestItem, dict[str, Chunk]]]:
    """Every policy and help item with its sections by clause id."""
    for item in items:
        if item.kind != "capability":
            chunks = chunk_item(item.model_copy(update={"questions": {}}))
            yield item, {c.clause_id: c for c in chunks}


def attach(items: Sequence[IngestItem], stored: Mapping) -> list[IngestItem]:
    """``items`` as the backend sends them: with their stored entries, which the service checks."""
    return [
        item
        if item.kind == "capability"
        else IngestItem.model_validate(item.model_dump() | {"questions": stored.get(item.ref, {})})
        for item in items
    ]


def drift(items: Sequence[IngestItem], stored: Mapping) -> list[str]:
    """What keeps ``stored`` from answering exactly the current sections of ``items``."""
    problems = []
    sections = {item.ref: found for item, found in documents(items)}
    for ref, found in sections.items():
        for clause, section in found.items():
            entry = stored.get(ref, {}).get(clause)
            if entry is None:
                problems.append(f"{ref} {clause}: no questions")
            elif entry.get("hash") != section_hash(section):
                problems.append(f"{ref} {clause}: the text has changed")
            else:
                try:
                    _check(clause, entry.get("questions"))
                except ValueError as error:
                    problems.append(f"{ref} {error}")
    return problems + [
        f"{ref} {clause}: no such section"
        for ref, entries in stored.items()
        for clause in entries
        if clause not in sections.get(ref, {})
    ]


def parse(answer: str, clauses: Collection[str]) -> dict[str, list[str]]:
    """The questions of a model answer; ``ValueError`` names the first check it fails."""
    start, end = answer.find("{"), answer.rfind("}")
    if start < 0 or end < start:
        raise ValueError("no JSON object")
    found = json.loads(answer[start : end + 1])
    if set(found) != set(clauses):
        raise ValueError(f"sections differ: {sorted(set(found) ^ set(clauses))}")
    for clause, asked in found.items():
        _check(clause, asked)
    return {clause: [q.strip() for q in found[clause]] for clause in clauses}


def _check(clause: str, asked: object) -> None:
    if not isinstance(asked, list) or not all(isinstance(q, str) for q in asked):
        raise ValueError(f"{clause}: not a list of questions")
    if len(asked) != PER_SECTION or len({q.strip().casefold() for q in asked}) != PER_SECTION:
        raise ValueError(f"{clause}: not {PER_SECTION} different questions")
    for q in asked:
        if not GREEK.search(q) or ID.search(q):
            raise ValueError(f"{clause}: not a Greek question without ids: {q}")


def prompt(item: IngestItem, sections: Mapping[str, Chunk]) -> str:
    head = TASK.format(ids=", ".join(sections), title=item.title, audiences=", ".join(item.audiences))
    return head + "".join(
        f'\n<section id="{clause}">\n{s.heading_path}\n{s.body}\n</section>\n' for clause, s in sections.items()
    )


def generate(items: Sequence[IngestItem], ask: Callable[[str], str], out: Path) -> None:
    """Ask for the sections ``out`` does not answer yet, one document at a time, saving after each.

    Entries of sections and documents that no longer exist are removed.
    """
    stored = json.loads(out.read_text(encoding="utf-8")) if out.is_file() else {}
    found_documents = list(documents(items))
    kept = {
        item.ref: {c: e for c, e in stored.get(item.ref, {}).items() if c in sections}
        for item, sections in found_documents
    }
    kept = {ref: entries for ref, entries in kept.items() if entries}
    if kept != stored:
        stored = kept
        _save(stored, out)
    for item, sections in found_documents:
        entries = stored.get(item.ref, {})
        if all(entries.get(c, {}).get("hash") == section_hash(s) for c, s in sections.items()):
            continue
        text = prompt(item, sections)
        for attempt in range(1, ATTEMPTS + 1):
            try:
                found = parse(ask(text), sections)
                break
            except ValueError as error:
                print(f"{item.ref}: attempt {attempt} refused: {error}", flush=True)
                if attempt == ATTEMPTS:
                    raise
        stored[item.ref] = {c: {"hash": section_hash(s), "questions": found[c]} for c, s in sections.items()}
        _save(stored, out)
        print(f"{item.ref}: {len(sections)} sections", flush=True)


def _save(stored: Mapping, out: Path) -> None:
    out.write_text(json.dumps(stored, ensure_ascii=False, indent=1), encoding="utf-8")


def claude(directory: Path) -> Callable[[str], str]:
    def ask(text: str) -> str:
        done = subprocess.run(
            [
                "claude",
                "-p",
                "--safe-mode",
                "--tools",
                "",
                "--strict-mcp-config",
                "--no-session-persistence",
                "--model",
                MODEL,
                "--system-prompt",
                SYSTEM,
            ],
            input=text,
            cwd=directory,
            capture_output=True,
            text=True,
            timeout=600,
            check=True,
        )
        return done.stdout

    return ask


def main(argv: Sequence[str] | None = None) -> None:
    # Imported here: compare_models reads the questions this module writes.
    from corpus.catalogue import REPO
    from eval.compare_models import corpus_items

    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    with tempfile.TemporaryDirectory() as empty:
        generate(corpus_items(REPO / "docs"), claude(Path(empty)), args.out.resolve())


if __name__ == "__main__":
    main()
