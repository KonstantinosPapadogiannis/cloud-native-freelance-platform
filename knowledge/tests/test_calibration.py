"""The similarity floor that is deployed must be the one the evaluation calibrated."""

import hashlib
import json
import re
from pathlib import Path

from app.config import Settings

KNOWLEDGE = Path(__file__).parents[1]
RECORD = json.loads((KNOWLEDGE / "eval" / "calibration.json").read_text(encoding="utf-8"))


def test_compose_deploys_no_similarity_floor():
    compose = (KNOWLEDGE.parent / "docker" / "docker-compose.yml").read_text(encoding="utf-8")

    assert not re.search(r"^\s*KNOWLEDGE_MIN_SIMILARITY:", compose, re.M)


def test_the_app_has_no_floor_unless_one_is_set(monkeypatch):
    monkeypatch.delenv("KNOWLEDGE_MIN_SIMILARITY", raising=False)

    assert Settings().min_similarity is None


def test_the_floor_was_calibrated_on_the_current_dev_questions():
    golden = (KNOWLEDGE / "eval" / "golden" / "dev.jsonl").read_bytes()

    assert hashlib.sha256(golden).hexdigest() == RECORD["golden_sha256"]
