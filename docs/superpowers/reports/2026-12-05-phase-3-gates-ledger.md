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

### Task 4, step 1: cause of group 2 (`own_help_article`), measured 2026-12-05

Corpus at `--as-of 2026-12-05`, `bge-int8`, `docs/knowledge/questions.json` unchanged (the baseline's `questions.before.json` is identical), throwaway pgvector on :5461 (removed after). Dense search, top 60 per question, cosine similarity of the best text or generated question of each section. Script: scratchpad `cause.py` (not committed).

- Group size on the 12-05 corpus is **19 questions** (the ledger above says 18 on the 12-03 corpus). 23 expected `H-*` ids are missing from the top 5; 1 of them (H-FRL-WRK-3, dev-033) is not in the top 60 at all.
- **Rank of the missing `H-*` id:** 6 to 10 for 8 of 22 found; 11 to 15 for 4; 16 to 22 for 7; 26, 43, 50 for 3. Median similarity gap to the 5th hit is **0.033** (14 of 22 within 0.04; 3 above 0.06). Top-1 similarities are 0.66 to 0.85, so the winners are not much better matches.
- **Who wins:** the top 5 of these questions already holds at least 2 help articles in 13 of 19 (between 2 and 4 help items). Only 6 of 19 have fewer than 2. The winners are mostly other help articles or clauses of the same topic, not general policy crowding out help.
- **Reading:** the gap is small, so a ranking prior can reach the near misses (ranks 6 to 11, 12 ids), but the plan's Experiment A (at least 2 help items in the top 5) changes the top 5 of only 6 questions, because the other 13 already have them. It cannot be expected to lift the group much; the far misses (rank > 20, 5 ids, plus the one absent) are a content gap that no reordering reaches.

### Task 4 and Task 5 experiments on dev, 2026-12-05 (all reverted, none implemented)

Method: one ingest of the 12-05 corpus (`bge-int8`, the same questions file), dense top 60 per dev question saved once, every variant computed on that list as a re-ordering of the top 5 (the audience filter is untouched, nothing leaves the list the SQL query returned). The unmodified order gives **0.661**, the same as the baseline run, so the offline method reproduces the harness. Ceilings of the same list: Recall@10 0.762, @20 0.842, @60 0.932. Per-group deltas are the change in mean recall of the questions in that failure group.

| Experiment | Recall@5 all | Questions up / down | Own-help group | Decision |
|---|---|---|---|---|
| Baseline | 0.661 | | | |
| A, at least 1 help item in top 5 | 0.645 (-0.016) | 0 / 5 | -0.018 | Reverted |
| A, at least 2 help items (the plan's quota) | 0.624 (-0.037) | 3 / 10 | +0.050 | Reverted |
| A, at least 3 help items | 0.576 (-0.085) | 4 / 24 | +0.092 | Reverted |
| Group 4, add λ × best sibling score, λ 0.1 / 0.2 / 0.3 / 0.5 / 0.8 / 1.0, sibling = same clause section (MSG-1.x) or same help topic | 0.639 / 0.616 / 0.606 / 0.597 / 0.541 / 0.517 | best 5 / 11 | sibling group -0.015 at λ 0.1, other groups worse | Reverted |
| Group 4, score = max(own, μ × best sibling), μ 0.8 / 0.9 / 0.95 | 0.661 / 0.649 / 0.608 | 0 / 0, 1 / 4, 4 / 19 | none | Reverted |

Findings.
- The quota helps the group it targets (+0.05 for two help items) and costs more everywhere else: the help article is not the right answer for most questions where it displaces a policy clause (own help article fixed in 3 questions, 10 others lose a label). A route-free, role-free prior cannot tell them apart.
- Sibling boosting moves siblings up but pushes out clauses the question needs; the sibling group itself does not gain (-0.015 at the smallest λ). Section grouping inside the same document is too coarse: policies have no `##` section titles, only `### ID title` clauses, so the "parent line" of the plan (document title plus section title) is already what `heading_path` holds, and no new text can be added without inventing section titles. A first run that grouped by whole policy document was discarded for that reason.
- Experiment B (route hint as a ranking prior) is **not measured**: dev questions carry no route, so no dev effect can be claimed (plan step 3). It goes to the live loop in Task 6.
- Group 3 (5 ambiguous) needs the owner's rulings; group 1 (payments) content change was already reverted in Task 3.
- With no change kept, dev Recall@5 stays **0.661**, 0.239 below the gate. By the stop rule of Task 5 step 3 this is **D2** for the owner: (a) the next ranked proposals of the 12-04 ledger (embedder comparison, BM25 with Greek stemming, all permitted text in context), or (b) an amendment A16 moving the retrieval gate to the answer level. Ceiling data for that choice: the expected clauses are in the top 20 for 0.842 and in the top 60 for 0.932 of the labels, so a stronger second stage over 20 to 60 candidates has room that re-ordering by source or by section does not.

## Task 6, step 1: answer-level noise on dev, 2026-12-05

`answers-3`, `claude-sonnet-5-5`, k=10, no floor, 3 runs over the same retrieval (`bge-int8`, corpus `--as-of 2026-12-05`, `docs/knowledge/questions.json` unchanged, throwaway pgvector). Dev: 151 questions, 123 answerable. test2 not used. `python -m eval.answers.run retrieve` gained `--as-of` (default unchanged).

| Run | Citation correctness (of answered) | False abstention | Answerable with at least 1 expected clause cited | Abstention |
|---|---|---|---|---|
| 1 | 0.953 | 0.130 (16/123) | 0.829 | 1.000 |
| 2 | 0.944 | 0.130 (16/123) | 0.821 | 1.000 |
| 3 | 0.926 | 0.122 (15/123) | 0.813 | 1.000 |
| Mean (range) | 0.941 (0.926 to 0.953) | 0.127 (0.122 to 0.130) | 0.821 (0.813 to 0.829) | 1.000 |

Combination rule (A14), fixed here before any later number is read: the mean of the 3 runs, with the range reported next to it. A difference smaller than the range (0.008 false abstention, 0.027 correctness, 0.016 at-least-one) is noise. With the floor 0.493 false abstention is 0.146 to 0.171. Citation validity 1.000, no uncited answers.

Step 2, cause split: 91.1% of the answerable questions have an expected id among the 10 passages (same in all 3 runs). Of the 15 to 16 false abstentions per run, **9 to 10 have an expected passage in the context** (the model declines) and 6 do not (retrieval). Gate 0.05 is not met.
