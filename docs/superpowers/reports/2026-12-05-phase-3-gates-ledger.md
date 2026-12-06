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

## Phase 2 (offline retrieval strategy): fusion, 2026-12-06. Decision: not accepted as a production change

Dev only (151 questions, 123 answerable); test and test2 not used. Nothing under `knowledge/app`, Docker or the production service was changed. Scripts and raw outputs are in `~/Downloads/GitHub/phase2-scratch/` (outside the repo). The baseline is dense top-k with the deployed configuration: no similarity floor (`KNOWLEDGE_MIN_SIMILARITY` is unset in the seed stack).

**Retrieval, baseline against the champion** (RRF, k=10, over dense, dense on the text only, BM25 on Postgres stems, question index; locked before the cross-validation):

| Metric | Dense | Champion |
|---|---|---|
| Recall@5 / @10 | 0.661 / 0.762 | 0.690 / 0.794 |
| Any expected clause @10 | 0.911 | 0.935 |
| All expected clauses @10 | 0.593 | 0.650 |

Channels alone at k=10: dense 0.762, question index 0.762, text only 0.663, BM25 0.357. The exact-id channel could not be measured: no dev question names a clause id. RRF over dense and BM25 alone lowers Recall@10 (0.714 at k=10, 0.564 at k=60).

**Audit, dense = question index.** The score of the nearest generated question is at least the text score for 99.9% of the query/chunk pairs, so the two rankings give the same top-60 in 150 of 151 questions and the same top-10 in all. They are one channel, not two. The champion is therefore the dense channel counted twice, plus text only, plus BM25.

**2-fold cross-validation** (family locked: dense, the RRF champion, convex fusion with a in {0.7, 0.8, 0.85}; the choice made on the training half only, measured on the other half, against dense on the same questions). The candidates had already been seen on all of dev, so this is not fully independent. Seed 0: RRF chosen in both folds, Recall@10 +0.024 and +0.041. Over 200 random splits (400 validation folds): RRF chosen 359 times, mean Recall@10 +0.028, positive in 96%, worst fold -0.011; all-labels@10 +0.051, never negative.

**Answer level** (`answers-5`, `claude-sonnet-5-5`, k=10, no floor, 3 runs per arm, same prompt; the baseline retrieval is the real `search` output, the champion replaces only the policy and help documents, the catalogue entries are identical). Mean of 3 runs with the range:

| Metric | Dense | Champion |
|---|---|---|
| False abstention | 0.065 (0.057 to 0.073) | 0.076 (0.073 to 0.081) |
| Answerable with at least 1 expected clause cited | 0.864 (0.862 to 0.870) | 0.881 (0.878 to 0.886) |
| Citation correctness (of answered) | 0.925 (0.922 to 0.930) | 0.953 (0.947 to 0.965) |
| Abstention on unanswerable | 0.821 (0.786 to 0.857) | 0.857 (0.821 to 0.893) |
| Citation validity / uncited answers | 1.000 / 0 | 1.000 / 0 |
| Answer call time, p50 / p95 | 3.25 s / 6.26 s | 3.13 s / 6.26 s |

The per-question paired difference in "at least 1 expected cited" is 5 questions up, 4 down, mean +0.016, bootstrap interval -0.022 to +0.057. False abstention went up by 0.011, which is more than the 0.008 range of the earlier noise measurement; the gate 0.05 is met by neither arm with the floor (0.114 to 0.122). Unsupported claims were not measured: the harness has no check for them.

**Service checks** (throwaway pgvector, no embedding time): leakage 0 chunks outside the readable set in 4 roles x 151 queries, and the numpy mask equals the SQL filter for every role. Latency of the retrieval step: dense 7.1 ms p50 / 8.9 ms p95, champion 18.0 ms / 22.6 ms (three scans 16.2 ms, query stemming 0.4 ms, BM25 1.2 ms, fusion 0.2 ms); embedding 34 ms p50 and the model call about 3 s are common to both. The lexical channel measured here is an in-process BM25, not the existing `lexical_search` (prefix tsquery, used only for named ids); its statistics are computed over every chunk, readable or not.

**Decision.** Recorded as not accepted as a production improvement. Retrieval improves in both folds and no leakage or latency regression was found, but the answer-level gain is inside the run-to-run noise and false abstention did not fall (+0.011), which was the aim; unsupported claims are unmeasured. The prompt version differs from the earlier noise run (`answers-3`, false abstention 0.127), so the two tables are not comparable. Phases 3 onward are unaffected by this decision and still need the owner's go. No gate was changed and nothing was pushed.

### Recorded before the Phase 3 evidence-set work (owner decision 2026-12-06)

1. The fusion improves Recall@10 (0.762 to 0.794) and all-labels@10 (0.593 to 0.650) but raises answer-level false abstention by 0.011 (0.065 to 0.076). Phase 2 closes as not accepted as a production change; `retrieval.py`, Docker and the production stack stay as they are.
2. Dense and question-index are not independent channels: the generated-question score is at least the text score for 99.9% of query/chunk pairs, and both give the same top-10 in all 151 dev questions.
3. The answer-level numbers of `answers-5` (false abstention 0.065 dense) are not comparable with the `answers-3` table above (0.127). Any later comparison uses one prompt version for both arms.
4. Unsupported claims are not a measured metric: the harness has no check for them. Future evaluation task: add a claim-level support check (a judge over answer text against the cited passages, validated on a hand-labelled sample) before any gate mentions it.
5. Phase 3 (evidence-set selection) starts from the dense baseline: dense top-60 as the candidate pool, the production top-10 as baseline; the fusion is not a prerequisite. The Phase 2 scratch files (`~/Downloads/GitHub/phase2-scratch/`, container `kn-bench-pg`) stay until the owner confirms deletion after this ledger is committed.

## Phase 3 (evidence-set selection over the dense baseline), 2026-12-06. Decision: rejected, no answer-level run

Dev only; offline; pool = dense top-60 of readable chunks, baseline = its first 10 (identical to production top-10, 151 of 151). Family locked before any number was read: MMR with lambda 0.9, 0.8, 0.7 (similarity between chunks = cosine of the text embeddings), each with no kept prefix or the first 5 kept; a per-document cap of 2 or 3 chunks. Selection in the 2-fold cross-validation by Recall@10 on the training half. Scripts in `~/Downloads/GitHub/phase2-scratch/sel.py`, `sib.py`.

| Candidate | R@5 | R@10 | any@10 | all@10 | R@10 on multi-label (86) | R@10 up/down vs dense | Distinct documents in top-10 |
|---|---|---|---|---|---|---|---|
| dense | 0.661 | 0.762 | 0.911 | 0.593 | 0.706 | - | 6.5 |
| MMR 0.9, keep 5 | 0.661 | 0.749 | 0.911 | 0.577 | 0.675 | 1/8 | 6.8 |
| MMR 0.9, keep 0 | 0.619 | 0.742 | 0.902 | 0.569 | 0.666 | 1/10 | 6.8 |
| MMR 0.8, keep 5 | 0.661 | 0.732 | 0.902 | 0.553 | 0.651 | 2/16 | 7.0 |
| MMR 0.8, keep 0 | 0.586 | 0.699 | 0.870 | 0.512 | 0.615 | 1/22 | 7.1 |
| MMR 0.7, keep 5 | 0.661 | 0.691 | 0.862 | 0.512 | 0.628 | 1/23 | 7.3 |
| MMR 0.7, keep 0 | 0.489 | 0.635 | 0.821 | 0.463 | 0.559 | 1/32 | 7.4 |
| cap 3 per document | 0.658 | 0.726 | 0.894 | 0.537 | 0.667 | 1/11 | 6.9 |
| cap 2 per document | 0.642 | 0.702 | 0.878 | 0.504 | 0.632 | 2/19 | 7.5 |

Every candidate is below dense on every evidence metric. Cross-validation (200 random 2-fold splits): dense chosen in 343 of 400 training halves; the chosen candidate's validation difference in Recall@10 averages -0.005, never positive, worst -0.073.

Cause: the expected clauses are siblings. 36 of the 86 multi-label questions expect two or more clauses of the same document, and of the 72 expected clauses missing from the dense top-10, 47 (65%) belong to a document that already has another chunk in the top-10. Diversity pushes those siblings out; redundancy between chunks is the signal here, not noise.

Answer-level false abstention was not run: retrieval is strictly worse for every candidate, so a model run could not make one acceptable under the rule "no increase in false abstention". Leakage and citation validity cannot regress by construction (the selection takes chunks only from the readable pool), but that was not measured. Production unchanged; `retrieval.py` and Docker untouched.

Hypothesis, not tested and outside the locked family: the opposite move, expanding a retrieved document with its sibling clauses inside the same 10 slots (or a small extra budget), because 65% of the misses are in documents the search already found. It needs its own family, locked before measuring, and the owner's go.

## Phase 3b (targeted sibling expansion over the dense baseline), 2026-12-06. Decision: rejected, no answer-level run

Dev only; offline; script `~/Downloads/GitHub/phase2-scratch/sib2.py`. Family locked before any number was read: from the dense top-60, take the best B siblings (same ref, kind and effective dates as a document already in the dense top-10, not yet in it) with pool rank at most R, and let them replace the B lowest of the top-10 (budget stays 10); B in {1, 2}, R in {20, 40, 60}. No route hint, BM25, decomposition or new model.

| Variant | R@5 | R@10 | R@20 | any@10 | all@10 | multi-label R@10 | R@10 up/down | dR@10, bootstrap 95% | all@10 up/down |
|---|---|---|---|---|---|---|---|---|---|
| dense | 0.661 | 0.762 | 0.842 | 0.911 | 0.593 | 0.706 | - | - | - |
| B=1 (R 20, 40, 60) | 0.661 | 0.770 | 0.842 | 0.927 | 0.602 | 0.706 | 4/3 | +0.008 (-0.011 to +0.032) | 2/1 |
| B=2 (R 20, 40, 60) | 0.661 | 0.773 | 0.842 | 0.919 | 0.610 | 0.710 | 7/6 | +0.011 (-0.014 to +0.039) | 4/2 |

R has no effect: every sibling picked lies within pool rank 20. Per failure group (dR@10, B=1 / B=2): indirect_payment +0.117 / +0.067, own_help_article 0 / +0.033, sibling_clause -0.006 / +0.001, ambiguous 0, nothing_found 0.

Cross-validation (200 random 2-fold splits, 400 validation folds, choice by Recall@10 on the training half): chosen B=2 R=20 in 201, B=1 R=20 in 136, dense in 63. Validation dR@10 averages +0.003, positive in 53% of folds, negative in 29%, worst -0.025; all-labels@10 +0.005 (positive 33%, negative 12%, worst -0.033); multi-label R@10 **-0.004** (negative in 53%); regressions up in 81% of folds (mean +2.3 questions). Fixed variants on the two halves of seed 0: B=1 +0.003 / +0.013, B=2 -0.002 / +0.024.

Against the keep rules (better Recall@10 or all-labels@10, no worse validation fold, no meaningful rise in regressions, multi-label not worse): the gain is inside the bootstrap interval, B=2 has a worse validation fold, regressions rise, and the multi-label metric does not improve in validation. Not kept. No Claude answer calls were made. Production, `retrieval.py`, Docker and :3020 untouched.

Reading: the hypothesis that 65% of the misses sit in documents already found is true, but the sibling the dense ranking offers within the pool is mostly not the missing one; a gain on indirect_payment (+0.07 to +0.12, 10 questions) is offset by displaced top-10 passages elsewhere. The retrieval direction on the dense baseline is closed as not proven. Next candidates, not started: a corpus and label audit of the 64 dev failures (are the labels or the clause splits at fault) or Phase 4.

## Dev label review and re-measurement, 2026-12-06 (commits f228a0a, 2c9e734)

The manual audit of the 64 dev failures (`2026-12-06-dev-failure-audit.md`) classified them as 30 label errors, 13 retrieval misses, 12 query-language gaps, 3 corpus gaps, 2 chunking, 4 clarify, 0 generation-only. The owner reviewed the 10 borderline cases (`2026-12-06-dev-label-review.md`) and the result was applied to `dev.jsonl` in 2c9e734: 8 over-broad labels removed, 2 missing labels added (PROJ-3.3 only on dev-014, PRIV-5.2 only on dev-022). Only `golden_sha256` changed in `calibration.json`.

Re-measurement: offline, dense baseline top-60 unchanged, 123 answerable questions. Only the labels moved. Script `~/Downloads/GitHub/phase2-scratch/reeval.py`, output `out/REEVAL_NEW_DEV_LABELS.md`.

| Metric | Before | After |
|---|---|---|
| R@5 | 0.661 | 0.668 |
| R@10 | 0.762 | 0.773 |
| any@5 | 0.829 | 0.829 |
| any@10 | 0.911 | 0.911 |
| all@5 | 0.480 | 0.496 |
| all@10 | 0.594 | 0.618 |
| failures@5 | 64 | 62 |

Failure groups after the change (62): sibling_clause 23, own_help_article 19, indirect_payment 9, nothing_found 6, ambiguous 5.

Per question (R@5):
- dev-015 0.50 to 1.00 and dev-016 0.67 to 1.00: now pass.
- dev-022 0.33 to 0.50: AI-3.2 at rank 2, PRIV-5.2 at rank 6 (outside the top-5). Pending verification.
- dev-085 0.67 to 0.50: H-CLI-PRJ-1 at rank 7, H-CLI-DSH-3 at rank 1. The label change is semantically correct and lowers this metric; it is not a retrieval regression.
- dev-014 unchanged at 0.33 (APP-2 rank 10, APP-3 rank 3, PROJ-3.3 rank 16) and dev-113 unchanged at 0.00 (MSG-3.2 rank 11, H-ADM-REP-2 rank 10): both remain failures.
- dev-149: labels unchanged; probable corpus gap (no clause covers rejecting a new registration).

Rules unchanged:
- The Recall gate does not change.
- The `recall_at_5*` values in `calibration.json` (0.689, 0.654, ...) are historical, measured on the old labels. They are not new measurements and were not recomputed.
- `knowledge/tests/test_golden.py::test_test2_set_is_frozen` fails because `knowledge/eval/golden/test2.sha256` does not exist. This predates the label work and is unrelated to it.
- `test.jsonl`, `test2.jsonl`, their hashes, policies, corpus, retrieval code and Docker were not touched.

## Alias experiment v1 (offline, dev), 2026-12-06. Decision: rejected, no answer-level run

Dev only (labels of 2c9e734, 123 answerable); offline; production, corpus files, `test.jsonl`, `test2.jsonl`, Docker untouched. The map (7 pairs, 14 directed rules: αγγελία/έργο/project, λεφτά/πληρωθώ/πληρωμή, απενεργοποιώ χρήστη/ανάκληση έγκρισης, κόβω αγγελία/απόρριψη, τηλέφωνο/επικοινωνία, εκτός εφαρμογής/email) came only from the failure audit and the owner's examples. It was locked with hashes before any number: append the counterpart term once, no chaining, applied to all 151 queries, all 531 chunk texts (246 change) and all 2135 generated questions (466 change). The same bge-m3 int8 model, scoring, masks and top-60 as the dense baseline. The scratch files (`alias_map_v1.json`, scripts, `LOCK.md`) stay outside the repo.

### Re-ingest noise floor

The int8 model gives a different vector for the same text depending on the batch it is in (dynamic quantisation; cosine down to 0.965 between a text embedded alone and in a batch of 4). Production embeds one query per request, so query vectors are stable and reproduce exactly. Chunk texts and generated questions are embedded in batches at ingest. Re-ingesting the unchanged corpus in the original order reproduces the stored vectors bit for bit; any other composition does not. Five null rebuilds (unchanged corpus, shuffled list order) and one build with every text alone, against the stored baseline:

| Build, no aliases | R@5 | R@10 | dR@5 | dR@10 |
|---|---|---|---|---|
| stored (production order) | 0.668 | 0.773 | - | - |
| shuffle 1 to 5 | 0.647 to 0.664 | 0.753 to 0.762 | -0.004 to -0.020 | -0.011 to -0.019 |
| every text alone (b1) | 0.651 | 0.766 | -0.016 | -0.007 |

The stored baseline is above all six alternatives (one draw out of seven, not significant). Recalibrated abstention on the same content moved between 0.107 and 0.214 across these builds; the cause was not investigated. Any change that touches the index carries this noise, so differences of about 0.02 in R@5 or R@10 between two indexes are not evidence until ingest is made deterministic.

### Result

Pure effect (aliases vs the no-alias build with every text alone, so unchanged texts have identical vectors): dR@5 0.000 [-0.029, +0.029], dR@10 +0.003 [-0.041, +0.047]; R@5 3 questions up and 3 down, R@10 12 up and 12 down. Deployment-like (aliased re-ingest in production batching vs stored): dR@5 -0.029 [-0.067, +0.008], dR@10 -0.008. Gates fixed before measuring: G1 (dR@5 > 0 with the interval above 0), G2 (no metric lower), G3 (no question with lower R@5 or R@10), G4 (calibrated false abstention not higher), G5 (deployment-like dR@5 above the best null rebuild). All failed in both pairs, so no answer-level run.

Per question (pure effect, R@5): up dev-019 0.00 to 0.50, dev-057 0.00 to 0.50, dev-120 0.00 to 1.00; down dev-012 1.00 to 0.50, dev-132 1.00 to 0.50, dev-140 1.00 to 0.00. Audit class QL (12 questions, in-sample because the map came from them): dR@5 +0.125. The 88 questions whose query fires no rule: dR@5 0.000, 0 up, 0 down. Leave-one-pair-out variants moved dR@5 by -0.007 to +0.005 (one or two questions), which is not interpretable.

Reading (hypothesis, not tested): the gains come from rules that rewrite a colloquial word into a corpus term; the losses come from the reverse rules on very frequent words (project, email), which reach half the corpus. A v2 cannot be tuned on dev, which is now in-sample for this map.

Consequence: before any corpus rewriting, ingest must be made reproducible, or every corpus change must be compared with several null rebuilds.

## Deterministic ingest (one text per model call), 2026-12-06. Decision: adopted (commit 493db5c)

Question: does embedding chunks and generated questions one text per call remove the re-ingest noise found in the alias experiment? Queries stay one per call, as in production. Offline, dev labels of 2c9e734, 531 chunks and 2135 generated questions, bge-m3 int8. Criteria were written before the runs: C1 same text gives the same vector within 1e-6; C2 null rebuilds give the same rankings, metrics and recalibrated abstention; C3 acceptable cost.

| Build | Order | Threads | Vectors vs reference | Top-60 identical (of 151) | R@5 | R@10 | abstention | time | peak RSS |
|---|---|---|---|---|---|---|---|---|---|
| batch 4, stored order, 2 runs | original | default | bit-identical to stored | 151 / 151 | 0.668 | 0.773 | 0.107 | 62-72 s | 1.25-1.31 GB |
| batch 4, shuffled | seed 1 | default | 75 of 531 chunks and 11 of 2135 questions equal, min cos 0.966 | 0 / 151 | 0.654 | 0.759 | 0.214 | | |
| batch 1, 6 builds | original and seeds 1-5 | default | bit-identical | 151 / 151 each | 0.652 | 0.766 | 0.107 | 80-95 s | 1.04 GB |
| batch 1 | seed 0 | 1 and 2 | bit-identical | 151 / 151 each | 0.652 | 0.766 | 0.107 | 235 s and 129 s | 1.02-1.05 GB |

C1 and C2 hold: eight batch-1 builds, including shuffled order and 1, 2 and default ORT threads, gave exactly the same vectors, rankings, metrics and abstention. C3: about 1.2x the embedding time (the one-thread run is slow because it is limited to one thread, not because of batch 1) and about 200 MB less peak memory.

New dev baseline (batch 1, same labels): R@5 0.6515, R@10 0.7661, any@5 0.813, any@10 0.894, all@5 0.488, all@10 0.626, failures@5 63, recalibrated threshold 0.4888, abstention 0.107, false abstention 0.033. Against the old stored baseline this is dR@5 -0.016 and dR@10 -0.007. That is within the earlier noise floor (-0.02 to 0): the stored vectors were one favourable draw of batch composition, not a better index. From now on every corpus or index change is compared with this baseline.

Production change: `EMBED_BATCH_SIZE = 1` in `knowledge/app/embedding.py` for the embedder only; the reranker keeps 4. A regression test pins that no model call holds two texts. Not done: the indexes on :3010 and :3020 and `calibration.json` still hold batch-4 vectors and the old threshold. They change at the next ingest, which needs the owner's go.

Open: the abstention spread across batch-4 rebuilds (0.107 to 0.214) is not explained; it disappears with deterministic vectors but its cause was not investigated.

## Phase 4 (offline corpus candidates K1 to K4), 2026-12-06. Decision: rejected, no production change

Question: can rewriting or adding help text close the audit's corpus gaps and partial-coverage cases? Offline only, against the batch-1 baseline (labels of 2c9e734, embedder `b1`). Each candidate was applied alone to a copy of HEAD `272080f`, with its changed sections re-questioned by the normal generator. The candidate list, protocol, baseline configuration and hashes were locked before any number was seen. The baseline was reproduced exactly (R@5 0.6515, R@10 0.7661, any@5 0.813, any@10 0.894, all@5 0.488, all@10 0.626, 63 failures@5). Repo, :3020, :3010, labels and test sets were not changed. The four guard-test groups (golden copy, coverage, catalogue, questions drift, golden) passed on every candidate with its merged questions (78 tests each).

| Candidate | Change (help articles only) | Target | R@5 | R@10 | Regressions | Existing labels of the target |
|---|---|---|---|---|---|---|
| K1 | H-PUB-REG-3: registration sends no email, approval does | dev-084 | 0.6515 (0) | 0.7790 (+0.013) | dev-066 R@10 0.50 to 0.25; group ambiguous R@10 down | H-PUB-REG-3 rank 13 to 10, outside top 5 |
| K2 | H-PUB-HOW-3 rewritten from TERMS-2.1, MSG-2.2, PROJ-5.4, PROJ-6.1 | 088, 100, 019, 090, 089 | 0.6515 (0) | 0.7661 (0) | none; false abstention 0.033 to 0.024 | no label moves |
| K3 | new H-PUB-POL-4: contact email, "no phone" | dev-110 | 0.6488 (-0.003) | 0.7641 (-0.002) | dev-032 R@5 0.67 to 0.33; dev-066 R@10 | TERMS-1.1 rank 16 to 17 |
| K4 | H-FRL-FND-2: "no limit on applications" | dev-097 | 0.6474 (-0.004) | 0.7743 (+0.008) | dev-029 R@5 1.00 to 0.50; all@5 0.488 to 0.480 | PROJ-2.2 rank 22 to 22 |

Keep rule (locked): no regression, a target gains on the existing labels, neither R@5 nor R@10 lower. All four fail. Controls dev-072, 074, 075, 079 (clarify cases) did not move, as expected; they stay outside corpus rewriting. dev-089 does not move at all (its labels are outside the top 60 and no candidate covers that situation).

### What the result shows

Under frozen labels a new chunk cannot raise a different, policy-labelled chunk, and every added or longer chunk takes places from other questions (K3, K4). The new sections do rank high as proposed labels: H-PUB-HOW-3 rank 2 for dev-088 and rank 5 for dev-019, H-PUB-POL-4 rank 1 for dev-110, H-FRL-FND-2 rank 3 for dev-097. So the experiment does not show that retrieval failed on these questions. It shows that simple rewriting of help articles cannot move a metric that counts only the labelled clause. The open problem is to tell wrong retrieval from a correct alternative source the metric does not recognise.

### Owner review of K1 to K4

- K1 stays rejected: zero Recall@5 gain and a regression on dev-066, although the added text is factual (checked against the registration and email code).
- K2 is relevant text, not new evidence. It paraphrases TERMS-2.1, MSG-2.2, PROJ-5.4 and PROJ-6.1, so it is an equivalent restatement of the same clauses. One sentence in it, that client and freelancer "agree on payment themselves", goes beyond what the clauses say. For dev-088 and dev-100 (when and how payment happens) neither the policies nor K2 gives a timing; the correct answer is that the platform neither handles nor sets payments. For dev-019 and dev-090 (refund) PROJ-6.1 says the platform does not resolve financial disputes. K2 must not be added to the labels to raise recall.
- K3 ("no phone"): verified against code, catalogue, policies and help. There is no phone field in the user model or Java code, no `tel:` link in `frontend/src`, no phone as a contact channel in any policy, help article or catalogue entry, and no contact page in the frontend. The only platform contact is the configured email (`app.contact-email`, default and k8s value `contact@ergohub.local`, rendered as `{{CONTACT_EMAIL}}` in TERMS-1.1). Policies mention phone numbers only for listings (none allowed) and for the assistant's redaction (AI-6.8). Not confirmed: the production environment value, and the fact that no policy or help text states the absence. A "no phone" sentence is a product commitment that stays true only while no phone is added. It needs explicit product/owner review before it is written anywhere.
- K4 ("no limit"): verified against code and deployment files. `ApplicationService` and the controller have no per-user count cap; the only constraint is the unique `(project_id, freelancer_id)` and the duplicate check, matching PROJ-2.2. The apply endpoint has no rate limiter (limiters exist only for auth, OAuth, passkey, password reset, registration and knowledge search), and no `limit_req` or ingress rate limit exists in docker, kubernetes, ansible or azure files. Not confirmed: that this is intended, rather than a missing limit. "There is no limit" is therefore a negative product claim and needs explicit product/owner review. No absence claim is added to the corpus before that.
- Clarify cases (072, 074, 075, 079) stay outside corpus rewriting.

### Equivalent evidence in the current top 5 (baseline, read-only)

The baseline top 5 already shows both kinds of failure. Wrong retrieval: dev-097 returns AI-5.1 (the assistant's per-minute limit), dev-088 returns TERMS-2.2 (usage is free) and PROJ-5.2. A possibly acceptable alternative the metric does not count: dev-110 returns PRIV-1.1 at rank 4, which gives the same contact email as TERMS-1.1, but only "for any data matter", so it is partial evidence; dev-019 returns H-CLI-PRJ-6 (chat and report buttons) at rank 1, the help twin of PROJ-6.1, whose sufficiency for a refund question is not established. These are examples for the schema below, not label decisions.

### Proposal: equivalent-evidence evaluation, separate from the existing gate

Approved by the owner on 2026-12-06 and implemented as `knowledge/eval/equivalence.py` (schema, validator, metrics, report; format and rules in `knowledge/eval/equivalence/README.md`). The alternatives file ships empty: none is added without a separate approval. On the stored baseline the report reproduces the existing numbers exactly (recall@5 0.6515, any@5 0.813, all@5 0.4878, 63 misses: 23 wrong retrieval, 40 partial, 0 accepted alternative). The text below is the original proposal; where the implementation is stricter (one alternative per line with a verbatim evidence sentence and `sufficiency` fixed to `full`), the README rules.

No label, metric, gate, policy, help article or retrieval code changes before the owner decides whether this is needed.
- Keep the current labels, metrics and gates exactly as they are. They remain the gate.
- Add an optional, separate field per answerable question: `requirements`, a list where each requirement is a set of acceptable chunks (any-of inside a requirement, all-of across requirements). The existing labels stay as the first member of each set.
- Add an alternative to a set only under a written evidence rule decided by the owner: the chunk alone must support the answer to the question (not merely be on topic), must not contradict the labelled clause, and must be dated and role-readable at AS_OF. Every addition is reviewed per question, and recorded with the reason, in the same way as the label review of 2c9e734.
- Report beside the old numbers, never instead of them: requirement-level recall@5/10 under the sets, and a split of the 63 failures@5 into (a) wrong retrieval: no acceptable chunk in the top 10; (b) accepted alternative: an acceptable chunk but no labelled one in the top 5; (c) partial: only some requirements met.
- Use only on dev for diagnosis. test and test2 stay frozen and unaffected.
- Risk: the sets are written by the same people who tune the corpus, so every set is fixed before measuring and counted separately; a gain that exists only under the sets is reported as such, not as a retrieval gain.

Scratch material (not in the repo): `~/Downloads/GitHub/phase4-scratch/` (LOCK files, `p4_eval.py`, `cand/K1..K4.patch`, `RESULTS.txt`, `REPORT_PHASE4.md`).
