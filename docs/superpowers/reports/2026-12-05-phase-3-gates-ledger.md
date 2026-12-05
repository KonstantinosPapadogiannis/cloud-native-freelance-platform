# Phase 3 gates ledger

Plan: `docs/superpowers/plans/2026-12-05-knowledge-rag-phase-3.md`. One table per gate, one row per change (config, dev numbers, kept or reverted). Dev split only until Task 6.

## Owner rulings (Task 1, 2026-12-05)

| Id | Ruling | Effect |
|---|---|---|
| D1 | dev-096 is **answerable** with `expected: ["MSG-1.8"]`. The old label was wrong: MSG-1.8 (types, 5 MB limit) answers the question. | Dev is now 123 answerable, 28 unanswerable or cross-role. Floor stays 0.4930. Recall@5 0.687 → 0.689, gated 0.651 → 0.654, abstention 0.103 → 0.107, false abstention 0.049. Recomputed offline from `k20-151.json`; `author` stays `builder`. |
| D2 | Open. Asked only if Task 5 ends below Recall@5 0.90. | none yet |
| D3a | Proper names and words the user wrote in the question (PayPal, Anthropic, Revolut, IBAN, odt, zip) **may** appear in the answer. | Task 7: one rule in `assistant/app/language.py`, a Latin token is allowed when it is in the user's question. |
| D3b | `hash` and `spam` go into the shared glossary. `ban` does not: the answer says «αποκλεισμός». | Task 7: glossary additions via the shared glossary file only. |

## Gate tables

Filled from Task 3 on.
