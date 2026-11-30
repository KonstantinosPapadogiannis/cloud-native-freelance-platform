"""Writes the search questions of every policy and help section, offline, from the texts alone.

    python -m eval.questions --out questions.json

Each document is one call of the ``claude`` command line in an empty directory, without tools, memory
or project instructions, so that nothing but the prompt below reaches the model. The answer passes
mechanical checks or is asked for again; nobody edits it. The file keeps the hash of the text each
question was written from, and questions of a changed text are left out.
"""

import argparse
import hashlib
import json
import re
import subprocess
import tempfile
from collections.abc import Callable, Collection, Iterator, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path

from app.chunking import embed_text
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


@dataclass(frozen=True)
class Section:
    heading_path: str
    body: str

    @property
    def hash(self) -> str:
        return hashlib.sha256(f"{self.heading_path}\n{self.body}".encode()).hexdigest()[:16]


def documents(items: Sequence[IngestItem]) -> Iterator[tuple[IngestItem, dict[str, Section]]]:
    """Every policy and help item with its sections by clause id."""
    for item in items:
        if item.kind != "capability":
            chunks = chunk_item(item.model_copy(update={"questions": {}}))
            yield item, {
                c.clause_id: Section(c.heading_path, embed_text(c).removeprefix(c.heading_path + "\n"))
                for c in chunks
            }


def attach(items: Sequence[IngestItem], stored: Mapping) -> list[IngestItem]:
    """``items`` with the stored questions that were written from their current text."""
    found = {}
    for item, sections in documents(items):
        entries = stored.get(item.ref, {})
        found[item.ref] = {
            clause: entries[clause]["questions"]
            for clause, section in sections.items()
            if entries.get(clause, {}).get("hash") == section.hash
        }
    return [
        item if item.kind == "capability" else item.model_copy(update={"questions": found[item.ref]})
        for item in items
    ]


def parse(answer: str, clauses: Collection[str]) -> dict[str, list[str]]:
    """The questions of a model answer; ``ValueError`` names the first check it fails."""
    start, end = answer.find("{"), answer.rfind("}")
    if start < 0 or end < start:
        raise ValueError("no JSON object")
    found = json.loads(answer[start:end + 1])
    if set(found) != set(clauses):
        raise ValueError(f"sections differ: {sorted(set(found) ^ set(clauses))}")
    for clause, asked in found.items():
        if not isinstance(asked, list) or not all(isinstance(q, str) for q in asked):
            raise ValueError(f"{clause}: not a list of questions")
        if len(asked) != PER_SECTION or len({q.strip().casefold() for q in asked}) != PER_SECTION:
            raise ValueError(f"{clause}: not {PER_SECTION} different questions")
        for q in asked:
            if not GREEK.search(q) or ID.search(q):
                raise ValueError(f"{clause}: not a Greek question without ids: {q}")
    return {clause: [q.strip() for q in found[clause]] for clause in clauses}


def prompt(item: IngestItem, sections: Mapping[str, Section]) -> str:
    head = TASK.format(ids=", ".join(sections), title=item.title,
                       audiences=", ".join(item.audiences))
    return head + "".join(
        f"\n<section id=\"{clause}\">\n{s.heading_path}\n{s.body}\n</section>\n"
        for clause, s in sections.items())


def generate(items: Sequence[IngestItem], ask: Callable[[str], str], out: Path) -> None:
    """Ask for the sections ``out`` does not answer yet, one document at a time, saving after each."""
    stored = json.loads(out.read_text(encoding="utf-8")) if out.is_file() else {}
    for item, sections in documents(items):
        entries = stored.get(item.ref, {})
        if all(entries.get(c, {}).get("hash") == s.hash for c, s in sections.items()):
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
        stored[item.ref] = {
            c: {"hash": s.hash, "questions": found[c]} for c, s in sections.items()}
        out.write_text(json.dumps(stored, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{item.ref}: {len(sections)} sections", flush=True)


def claude(directory: Path) -> Callable[[str], str]:
    def ask(text: str) -> str:
        done = subprocess.run(
            ["claude", "-p", "--safe-mode", "--tools", "", "--strict-mcp-config",
             "--no-session-persistence", "--model", MODEL, "--system-prompt", SYSTEM],
            input=text, cwd=directory, capture_output=True, text=True, timeout=600, check=True)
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
