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
