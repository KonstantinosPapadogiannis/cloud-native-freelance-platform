"""The similarity floor that is deployed must be the one the evaluation calibrated."""

import hashlib
import json
import re
from pathlib import Path

KNOWLEDGE = Path(__file__).parents[1]
RECORD = json.loads((KNOWLEDGE / "eval" / "calibration.json").read_text(encoding="utf-8"))


def test_compose_deploys_the_calibrated_floor():
    compose = (KNOWLEDGE.parent / "docker" / "docker-compose.yml").read_text(encoding="utf-8")

    deployed = re.findall(r'KNOWLEDGE_MIN_SIMILARITY: "([\d.]+)"', compose)

    assert [float(v) for v in deployed] == [RECORD["min_similarity"]]


def test_the_floor_was_calibrated_on_the_current_dev_questions():
    golden = (KNOWLEDGE / "eval" / "golden" / "dev.jsonl").read_bytes()

    assert hashlib.sha256(golden).hexdigest() == RECORD["golden_sha256"]
