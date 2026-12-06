# Equivalent evidence (dev only)

`dev.jsonl` lists chunks the owner accepts as an alternative for one expected id (one *requirement*) of a dev
question. It is read by `eval.equivalence`; the golden labels in `eval/golden/` and the metrics in
`eval.metrics` are not touched by it and stay the gate. The file is empty on purpose: no alternative is added
without a separate owner approval, one question at a time.

## Why

A dev question can miss its labelled clause and still retrieve a different chunk that answers the same
requirement. The existing metrics count that as a miss. They cannot tell it from wrong retrieval. This metric
separates the two without changing a label.

## Rules

1. A requirement is met when its label **or** an accepted alternative is in the top `k` (any-of).
2. The requirements of one question stay **all-of**: the equivalent recall is the share of requirements met.
3. An alternative must support the *same atomic requirement on its own*. A chunk that is only on topic, or
   gives part of the answer, is not an alternative (`sufficiency` other than `"full"` is refused).
4. Every alternative states the exact claim it covers, quotes the supporting sentence verbatim, and carries the
   owner's written justification, the approver and the date.
5. Dev only. The loader refuses any file but `dev.jsonl`, and a question id that is not in the dev split.

## Line format

One JSON object per line, exactly these fields, all non-empty strings:

```json
{"question": "dev-000", "label": "TERMS-0.0", "chunk": "TERMS-0.1", "claim": "the atomic claim of the requirement",
 "evidence": "a sentence copied word for word from the chunk", "sufficiency": "full",
 "justification": "why this chunk alone answers the claim", "approved_by": "owner", "approved_on": "2026-12-07"}
```

The loader checks: the question is an answerable dev question; `label` is one of its expected ids; `chunk` is a
published section that is not already a label, and the question's role may read it; `evidence` is a verbatim
part of the chunk; `sufficiency` is `"full"`; `approved_on` is an ISO date; no duplicate. It does **not** check
that the justification is true or that the clause is in force on the evaluation date: that is the owner's review.

## Report

```
python -m eval.equivalence RUN.json [--k 5] [--out report.json]
```

`RUN.json` is the output of `eval.compare_models`. The table shows recall, any and all at `k` for the existing
labels and for the requirements side by side. Every question that misses on the existing labels gets one group:

| Group | Meaning |
|---|---|
| `accepted_alternative` | every missed label is covered by an accepted alternative in the top `k` |
| `partial` | at least one requirement is met (by label or alternative) and at least one is not |
| `wrong_retrieval` | no requirement is met in the top `k` |

With no alternatives the equivalent numbers equal the existing ones, `accepted_alternative` is 0, `partial`
holds the questions with some but not all labels, and `wrong_retrieval` the questions with none. A gain that
exists only under the alternatives is reported as that, never as a retrieval gain.
