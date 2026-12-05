# Phase 3 gates ledger

Plan: `docs/superpowers/plans/2026-12-05-knowledge-rag-phase-3.md`. One table per gate, one row per change (config, dev numbers, kept or reverted). Dev split only until Task 6.

## Owner rulings (Task 1, 2026-12-05)

| Id | Ruling | Effect |
|---|---|---|
| D1 | dev-096 is **answerable** with `expected: ["MSG-1.8"]`. The old label was wrong: MSG-1.8 (types, 5 MB limit) answers the question. | Dev is now 123 answerable, 28 unanswerable or cross-role. Floor stays 0.4930. Recall@5 0.687 → 0.689, gated 0.651 → 0.654, abstention 0.103 → 0.107, false abstention 0.049. Recomputed offline from `k20-151.json`; `author` stays `builder`. |
| D2 | Open. Asked only if Task 5 ends below Recall@5 0.90. | none yet |
| D3a | Proper names and words the user wrote in the question (PayPal, Anthropic, Revolut, IBAN, odt, zip) **may** appear in the answer. | Task 7: one rule in `assistant/app/language.py`, a Latin token is allowed when it is in the user's question. |
| D3b | `hash` and `spam` go into the shared glossary. `ban` does not: the answer says «αποκλεισμός». | Task 7: glossary additions via the shared glossary file only. |

## Failure groups (Task 2, step 1)

`python -m eval.failure_groups <k20-151.json>` on the 151 dev questions after D1. 60 answerable questions have Recall@5 < 1. One group per miss, first matching rule wins (`knowledge/eval/failure_groups.py`). The script wins over the plan's estimates.

| Group | Plan | Script | Note |
|---|---|---|---|
| ambiguous | 5 | 5 | A hand-picked list (dev-066, 072, 074, 075, 079); the data cannot tell. A builder judgement, the owner may change it. |
| indirect_payment | 11 | 10 | A missed id is TERMS-2.1, MSG-2.2 or PROJ-6.1. |
| own_help_article | 12 | 18 | A missed id is an `H-*` article. The plan's 12 counted only losses to general clauses. |
| sibling_clause | about 30 | 23 | Some expected id is in the top 5, another is not. |
| nothing_found | none | 4 | Added: no expected id in the top 5 (dev-097, 110, 120, 131). |

## Gate tables

Filled from Task 3 on.

### Recall@5, dev (123 answerable), `bge-int8`, one row per change

The corpus changes on 2026-12-05 (`privacy/3`, `ai-assistant/2`), so the baseline for Task 3 is measured again at `--as-of 2026-12-05` with the same harness and the same questions file. It is **0.661**, not the 0.689 of the 12-03 corpus. Rows below compare against the 12-05 baseline.

| Change | Recall@5 all | Group 1 (10 questions) | Abstention | False abstention | Leakage | p95 | Decision |
|---|---|---|---|---|---|---|---|
| Baseline, as-of 12-05, no change | 0.661 (gated 0.638) | 0.133 | 0.107 | 0.049 | 0 | 78 ms | none |
| Task 3: `terms/2`, TERMS-2.1 rewritten to state plainly what the platform does about payments, refunds and payment disputes, in the users' words | 0.634 (gated 0.615) | 0.083 | 0.250 (threshold recalibrated 0.493 → 0.510) | 0.049 | 0 | 98 ms | **Reverted** |

Task 3 detail. Group 1 fell because dev-090 lost PROJ-6.1; the other nine questions did not move (dev-014 and dev-095 stay at one of their labels, seven stay at 0). The total fell more than group 1 explains: 4 questions outside group 1 went to 0 or lower (dev-030, 068, 077, 101, 149; dev-031 and 087 lost one label) and 2 rose (dev-084, dev-126). dev-077 (label TERMS-2.2) and dev-101 (TERMS-2.1, MSG-2.2) lost their label in the top 5. The new version adds 15 chunks and 75 generated questions that compete with the old ones, and the abstention floor, calibrated on dev, moved up. Cause not isolated: no run with the new text and the old questions was made, so the effect of the text and the effect of the generated questions are not separated. Rule of the plan: keep only if dev Recall@5 rises and abstention does not regress; both failed. The draft and its questions file are not in the repository. The harness gained `--as-of` (default unchanged) and `tests/test_content_has_no_golden_question.py` (passes on dev, test and test2).
