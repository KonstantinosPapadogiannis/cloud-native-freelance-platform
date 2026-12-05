# Knowledge, RAG, recommendations and MCP cooperation: design

Date: 2026-11-29. Branch `redesign` (both repositories). Status: **approved with the amendments below**.

## As built (2026-12-01)

This is the design as approved, not a description of the code. [Architecture](../../architecture.md) describes what runs.
Differences in retrieval: exact search without an HNSW index; ranking by embedding similarity, with only clauses named
by id fused in from the lexical search; no reranker in the service. Not built: MCP resources and the recommendation
tools. Not met: Recall@5 (0.608 on the development questions, gate 0.90). The test split has not been run.

### Phase 2 (2026-12-05)

Built: the query log, availability answers, MCP policy resources and the `get_policy` and `explain_availability` tools (31 in total), citations in the assistant with links to the exact clause version, and the owner's language review. The app asks for 10 passages and deploys no similarity floor. Measured on the frozen test split: Recall@5 0.633, abstention 1.000, false abstention 0.135, citation validity 100 %. Not met: Recall@5 (gate 0.90), false abstention (gate 0.05), the language check (8 findings, gate 0) and the old tools' tool choice (57 of 58 called, gate 58). The table is in `docs/superpowers/reports/2026-12-04-phase-2-gates.md`.

## 0. Amendments approved on 2026-11-29

These override the sections they name. The implementation plan is
`docs/superpowers/plans/2026-11-29-knowledge-rag-implementation.md`.

| # | Amendment | Overrides |
|---|---|---|
| A1 | The policy registry (documents, versions, hashes, effective dates, audiences, legal review state) lives in the backend (Flyway, JPA), loaded from `docs/policies` bundled in the jar. Schema `knowledge` holds only chunks and embeddings and can be rebuilt at any time. The backend pushes text to ingestion; the service makes no outbound calls. | §6, §8 |
| A2 | Read-only public policy pages (list, current and past versions, a clause anchor per paragraph) ship in phase 1. Acceptance and re-acceptance stay in phase 3. | §18 |
| A3 | Double-blind reviews leave this design and go to the backlog with their own design. Decision 4 is dropped. | §13, §17, §18 |
| A4 | Recommendation signals use existing data only: semantic similarity, freelancer skills and categories found in the project text (explained, e.g. "η περιγραφή αναφέρει React"), reputation, recency, recent activity. No budget against hourly rate; no new project fields without their own design. | §12 |
| A5 | Knowledge service memory limit 3 GB RSS. Candidates: bge-m3 + bge-reranker-v2-m3 as int8 ONNX (fp32 only as a quality reference), gte-multilingual-base + gte-multilingual-reranker-base, multilingual-e5-base without reranker as baseline. The reranker stays only if it raises Recall@5 within the p95 gate. Excluded: jina-reranker-v2 (CC-BY-NC), embeddinggemma (gated licence), mmarco-mMiniLMv2 (no Greek). | §10 |
| A6 | Every phase that changes behaviour ships new versions of the affected policy documents and help articles, with enforcement checks passing. This also applies to OAuth/passkeys and to payments later. | §18 |
| A7 | `draft` versions are never served. A `published` version with a future `effective_from` is shown as upcoming and excluded from search when `as_of` is today. New front-matter field `legal_review: pending | reviewed` drives the draft notice. The 15-day notice of Regulation (EU) 2019/1150 Art. 3(2) goes on the lawyer list. | §7, §15 |
| A8 | `knowledge_query_log` stores `user_id`, removed after 30 days, and redacts e-mail addresses, phone numbers and IBANs before storage; the privacy text says "pseudonymised". New decision 9: retention of `recommendation_event`, before phase 4. Profile embeddings live in a backend table with `ON DELETE CASCADE` (phase 4). Admin reads of a reported conversation are stored in an audit table (phase 1). | §8, §15, §17 |
| A9 | Topics without a function behind them: suspension is written as revocation of approval (operator commitment); appeal by e-mail is an operator commitment; review removal grounds come from `reviews`; self-service deletion is described as it works today and goes on the lawyer list. Missing business choices are collected per document at the start of writing. | §7 |
| A10 | Extra gate: false abstention on answerable questions ≤ 0.05. The golden set is split into dev and a frozen test set used only for the final choice. Questions are written in users' own words; at least 20 are written by the owner without looking at the texts. | §16 |
| A11 | Backlog items "pgvector matching" and "job-post drafting assistant" are covered by phases 4 and 5. Remote MCP clients use a manually issued bearer JWT; OAuth for MCP is out of scope. | §2 |
| A12 | The assistant knows the whole platform, strictly by role. A third corpus, help articles in Greek written separately for each dashboard (`docs/help/client/`, `docs/help/freelancer/`, `docs/help/admin/`, plus `docs/help/account/` for the account screens all three share and `docs/help/public/` for visitors), holds only what that role needs: what each screen shows, every button, what it does and what blocks it; no internals (endpoints, error codes, architecture). Each article carries `audiences`, `routes` and catalogue `actions`; every quoted UI label must exist in `frontend/src/i18n/el.ts`; CI fails when a route or mutating endpoint has no article for a role that reaches it. The user manual is **not** indexed (owner decision, 2026-11-29). Visibility: ADMIN sees ADMIN + common + PUBLIC, FREELANCER sees FREELANCER + common + PUBLIC, CLIENT sees CLIENT + common + PUBLIC, visitors see PUBLIC. A question about another role's function gets the same answer as insufficient evidence. The assistant panel sends the current route as a retrieval hint only (phase 2). | §7, §10, §11 |
| A13 | Assistant language standard: impeccable, natural Greek addressing the user in the singular as the UI does; IT terms stay in English, in Latin script and undeclined, only where the shared glossary allows them; no English sentences and no Greeklish; English only when the user writes in English. The glossary is one file used by the assistant prompt, the help articles and an automatic language check; phase 2 answers must pass that check and an owner review of a sample. | §10 ("Answer contract"), §16 |
| A14 | *(approved 2026-11-30)* "Not found" is judged at answer level: the calling model reads the retrieved texts and returns a verdict `{answered, cited_ids}`. The abstention (≥ 0.90) and false abstention (≤ 0.05) gates are both judged on that verdict: abstention is the share of unanswerable and cross-role questions with `answered: false`, false abstention the share of answerable questions with `answered: false`. A retrieval result of `insufficient_evidence` counts as `answered: false`. The retrieval threshold (0.502, calibrated on dev) stays unchanged until answers have been measured with and without it. Citation correctness is measured apart from the verdict, and citation validity stays at 100 %. The answer-level harness is built in phase 2; it needs a model, so these two gates run on demand with a recorded report that names the model and the prompt version, not in CI. The phase 1 model selection therefore does not judge the two abstention gates. Gate values, Recall@5, audience leakage and latency are unchanged. The answering model, the prompt and the way repeated runs are combined are fixed on dev before the single answer-level run on the test set. These gates cover the in-app assistant only; they do not guarantee how an external MCP client answers. | §10 (step 4), §16, §18 |
| A15 | *(approved 2026-11-30)* Policy and help sections are also found by the questions they answer. Five Greek questions per section are generated offline by a named model from that document's section texts and audiences only, accepted by mechanical checks and never hand-edited. They are committed as one file, `docs/knowledge/questions.json`, which keeps for each section a hash of the text its questions were written from. The backend bundles the file and sends each section's questions and hash with the item; the knowledge service stores questions only when the hash matches the text it chunks, and indexes the section without them otherwise. Questions are stored beside the chunk, are read only through it (so its audience and date filter applies), are never shown or cited, and a change in them rebuilds the index. A section ranks by the nearest of its text and its questions; the evidence check reads text similarity only; catalogue entries have no questions. CI, without calling a model, fails when a policy or help section has no questions or a stale hash. Regeneration is a manual step per changed document, rewrites the questions of all its sections, and its diff is reviewed in the commit. No user data reaches the generator and the service still makes no outbound calls. The report states the measured limits: on dev, Recall@5 rose from 0.583 to 0.686 on the first 75 questions and from 0.306 to 0.477 on 33 later questions written by Claude, while the 11 answerable owner-written questions went from 0.391 to 0.370; a gain for real users has not been shown. | §8, §9, §10 (step 2)

Owner decisions: 1, the operator is **ErgoHub**; the legal identity fields (legal name, address, tax id) stay placeholders that block any public deployment. 2, revocation of approval with a closed list of grounds (operator commitment) and appeal by e-mail within 14 days. 3, first response to a report within 5 working days (operator commitment). 6, minimum age 18 as a user obligation in `terms`; phase 3 adds the statement «Είμαι τουλάχιστον 18 ετών», no birth date. 7, re-acceptance for `terms` only; `privacy` changes are notified with a banner (to be confirmed by the lawyer). 4 dropped (A3); 5 before phase 2; 8 before phase 7; 9 before phase 4.

## 1. Intent

ErgoHub is a university project that is to become the owner's showcase after the thesis, built to production grade
with realism. The assistant today answers from live data through the MCP tools but has no source of truth for rules,
policies or "how do I do this". This design adds that source of truth, grounded recommendations and decision support,
and makes the MCP server the place where all of it is exposed to AI clients.

## 2. Goals, non-goals, anti-goals

### Goals

1. Policies of professional quality, versioned, public, and searchable with clause-level citations.
2. The assistant knows every action available to each role, where it is in the UI, its preconditions, and why it is
   unavailable right now for this user.
3. Hybrid retrieval (semantic and lexical) with reranking, evaluated in Greek.
4. Semantic search and explainable recommendations (projects for freelancers, freelancers for projects).
5. A reputation score and review ordering that are fair to new users and resistant to simple abuse.
6. Pre-publish listing check, report briefing for admins, admin quality dashboard.
7. The same capabilities for the in-app assistant and for any external MCP client.

### Non-goals

- Payments, escrow, contracts, formal disputes. None exist; no policy, answer or screen may imply they do.
- A learned ranking model in this design. There is no usage history yet; only the event logging that makes it possible.
- Indexing private content (chats, CVs, cover letters) in any shared index.
- Autonomous decisions about users: no automatic suspension, rejection or report resolution.

### Anti-goals (any of these is a failure even if the feature works)

- An existing MCP tool changes name, parameters, output shape or behaviour.
- The knowledge service becomes a second entry point that bypasses the MCP server or the backend.
- A user retrieves content outside their role, or the model states a rule that no cited clause supports.
- A policy describes behaviour the platform does not enforce, without saying it is a user obligation.
- Fabricated data in the UI, or ranking that cannot be explained.
- The rest of the platform stops working when the knowledge service is down.

## 3. Constraints

- Repository rules in `CLAUDE.md`: work on `redesign`, no AI attribution, no push without approval, Greek UI text,
  English code and commits.
- Order: the open items of `docs/superpowers/plans/2026-11-28-audit-closure.md` come first. This design may be
  planned now and built after them.
- The backend stays the only authority on identity, permissions and business state.
- One PostgreSQL (15). Flyway owns every schema change; take the next free version when implementing.
- Unit and API tests run on H2 with Flyway off. pgvector and full-text code needs PostgreSQL integration tests
  (Testcontainers is already used) and must not break H2 tests.
- Development machine: 16 cores, 26 GB RAM, about 7 GB free in normal use, no assumed GPU.
- The local assistant on :3010 uses a host `claude-cli` brain; production needs an API key.

## 4. Current state (read from the code on 2026-11-29)

The plan must re-verify these before any policy text relies on them.

| Area | Fact | Source |
|---|---|---|
| Roles | ADMIN, CLIENT, FREELANCER; registration only as CLIENT or FREELANCER, unverified until approved; login refused while pending | `AuthenticationService` |
| Project states | PENDING → APPROVED/DENIED (admin, reason required); DENIED → PENDING (owner); APPROVED → IN_PROGRESS (owner); IN_PROGRESS → COMPLETED (owner, admin, assignee) | `ProjectStateMachine` |
| Expiry | Hourly job moves PENDING/APPROVED projects past deadline to EXPIRED | `ProjectExpiryJob` |
| Applications | Only while APPROVED; one per freelancer per project; accepting assigns and rejects the other waiting ones | `ApplicationService` |
| CV | Visible to the applicant and the project owner only, never ADMIN | `AccessService.canDownloadCv` |
| Chat | Per project and freelancer; client starts it with an applicant; read-only after rejection or closure | `ChatThreads`, `ChatBlock` |
| Reports | Filed by client, assignee or applicant; admin reads the linked conversation only while the report is open; access is logged | `ReportService` |
| Reviews | Only on COMPLETED projects, once per author per project, client and assignee review each other, visible at once | `ReviewService` |
| Search | Text, category and city filters; no relevance ranking | `PublicDirectoryService` |
| Assistant retention | Conversations 90 days, action log 365 days | `application.properties`, `AssistantMemoryJob` |
| Assistant tools | Allow-list per role; unlisted tools are neither shown nor executable | `assistant/app/tool_policy.json`, `policy.py` |
| MCP | 28 tools and 2 prompts; talks to the backend over REST with the caller's JWT; output whitelisted in `views.py`; without a bearer token it falls back to environment credentials | `../ergohub-mcp` |

## 5. Approaches

| | How | Gains | Costs |
|---|---|---|---|
| A | Everything in the Python assistant service | Fast to build | Ranking and permissions leave the backend; external MCP clients get nothing unless they depend on the assistant |
| B | Everything in Spring (Spring AI) | One language | Still needs a separate model server; weaker evaluation tooling |
| **C (chosen by the owner, 2026-11-29)** | Small internal Python knowledge service for indexing, embeddings and reranking; permissions and ranking in Spring; MCP exposes the tools | Clear boundaries, backend stays the authority, every AI client benefits | One more container |

A separate vector database was rejected: the corpus is small and PostgreSQL with pgvector covers it.

## 6. Architecture

```
in-app assistant / Claude / ChatGPT / Cursor
        │ MCP
   ergohub-mcp ─────────── the only AI entry point
        │ REST + caller's JWT
   Spring backend ──────── identity, audience filter, state, ranking, audit
     │            │ internal HTTP + service key
 PostgreSQL     knowledge service ── chunking, embeddings, hybrid search, rerank
 + pgvector ◄───┘ (own schema, restricted DB role)
```

- The browser and MCP clients never reach the knowledge service. It is not routed by nginx or any ingress.
- The knowledge service holds no user identity and runs no LLM. The backend passes the allowed audiences derived from
  the JWT; the service applies them inside the SQL query. A client-supplied audience is ignored.
- Generation happens only in the calling model (assistant or external client). Retrieval returns evidence.
- Backend-to-service calls use a secret key, timeouts and a circuit breaker.

### Responsibilities

| Part | Owns | Must not |
|---|---|---|
| ergohub-mcp | Tool, resource and prompt contracts; output whitelisting | Search, rank or check roles itself |
| Backend | Permissions, eligibility, ranking, reputation, policy publication, audit | Compute embeddings |
| Knowledge service | Index and retrieval | Hold business rules or user data |
| Assistant | Conversation, tool choice, citation rendering, confirm cards | Read the knowledge service directly |

## 7. Knowledge sources

1. **Policies**: Markdown under `docs/policies/<slug>/<version>.md`.
2. **Capability catalogue**: one structured file per role (id, role, Greek title, UI route, steps, preconditions,
   backend endpoint, MCP tool if any, related policy clauses). A CI test fails when a navigation route, a mutating
   backend endpoint or an MCP tool has no entry or an explicit exclusion.
3. **Live state**: never indexed. It comes from the existing tools and the new eligibility endpoint.

Nothing else is indexed in phase 1. Developer docs and the user manual are candidates only after review.

### Policy document format

Front matter: `slug`, `title`, `version` (integer), `status` (`draft`/`published`), `effective_from`, `audiences`
(`PUBLIC`, `CLIENT`, `FREELANCER`, `ADMIN`), `change_summary`. Each clause has a stable id (`REV-3.2`) in its heading.
A published version is immutable (content hash checked in CI); changes create a new version. Ids are never reused.

### Writing standard

- Plain, formal Greek; one rule per clause; defined terms used consistently; short summary at the top of each document.
- Every clause is tagged: *enforced by the system*, *obligation of the user*, or *commitment of the operator*.
  Each *enforced* clause references the test or code that enforces it; CI checks the reference exists.
- Every document carries a visible draft notice until a lawyer has reviewed it. Legal references (GDPR, DSA,
  Regulation (EU) 2019/1150, Greek consumer and electronic commerce law) are verified against official sources during
  writing and listed for the lawyer; applicability is not asserted on our own authority.
- Business choices are never invented: they go to the owner decision list (section 17).

### Document set

| Slug | Audience | Covers |
|---|---|---|
| `terms` | public | Service scope, roles, obligations, liability limits, what the platform does not do (no payments) |
| `privacy` | public | Data categories, purposes, legal bases, retention, rights, processors including the LLM provider, admin access to reported chats |
| `cookies` | public | Browser storage actually used |
| `accounts` | public | Registration, approval, rejection reasons, suspension, deletion, password reset |
| `listings` | public | Allowed and forbidden content, quality requirements, admin review, resubmission |
| `projects` | public | Lifecycle, applications, assignment, completion, expiry |
| `messaging` | signed-in | Who may write to whom and when, conduct, read-only states |
| `reviews` | public | Eligibility, publication, reputation calculation, removal grounds |
| `reports` | signed-in | Filing, what the admin sees, outcomes, appeal |
| `ai-assistant` | public | What it can do, confirmation, limits, data sent to the provider, memory retention, human decisions |
| `ranking` | public | Main ranking parameters, what never counts, how to understand a recommendation |
| `admin-handbook` | admin | Review criteria and report handling; internal |

## 8. Data model (schema `knowledge` unless noted)

- `document` (slug, kind), `document_version` (version, status, effective_from, audiences, hash),
  `chunk` (version id, clause id, heading path, text, search vector, embedding, embedding model and dimension).
- Backend tables: `policy_acceptance` (user, slug, version, time), `knowledge_query_log` (role, query, result ids,
  scores, outcome, time; no user id after 30 days), `recommendation_event` (impression, click, apply, accept, with
  ranking version), reputation cache, review anomaly flags.

## 9. Ingestion

Chunk by clause or capability entry, never by fixed length; prefix the heading path to the embedded text; split only
over the model limit. Idempotent, hash-based, triggered at deploy and by an admin endpoint. A new index is built beside
the old one and switched atomically. Changing the embedding model rebuilds everything.

## 10. Retrieval

1. Normalise the query (Unicode, accents). Greeklish handling is measured before it is added.
2. Dense search (pgvector, cosine, HNSW) and lexical search (PostgreSQL full text for Greek plus accent folding),
   both filtered by audience and effective version. Native `ts_rank` is not BM25; a BM25 extension is adopted only if
   the evaluation shows the need.
3. Reciprocal rank fusion, then a cross-encoder reranker on the top candidates.
4. Below a calibrated threshold the result is `insufficient_evidence`.
5. Historical questions pass `as_of`; the version effective on that date is used. The default is today.

Candidate models `BAAI/bge-m3` and `BAAI/bge-reranker-v2-m3`, compared against at least one smaller multilingual pair
on the golden set. Selection is by measured quality, CPU latency and memory. Weights are pinned by revision.

### Answer contract

Each result returns `slug`, `version`, `clause_id`, `title`, `text`, `url`, `score`. The assistant cites clause ids for
every rule it states, renders them as cards that open the exact version, and says plainly when nothing was found.
Cited ids are checked against the returned set before display. Retrieved text is wrapped as untrusted data.

## 11. MCP cooperation

The 28 existing tools stay unchanged; their tests pass untouched. New tools are few, distinct and read-only.

| Tool | Roles | Returns |
|---|---|---|
| `search_knowledge` | all | Policy clauses and capability entries with citations; optional `as_of` |
| `get_policy` | all | One document or clause, current or at a date |
| `explain_availability` | all | For an action and target: allowed or not, reason codes from the backend, next step, clause ids |
| `recommend_projects` | FREELANCER | Ranked open projects with reasons |
| `recommend_freelancers` | CLIENT | Ranked freelancers for an owned project or a free-text need, with reasons |
| `check_listing` | CLIENT | Deterministic findings plus the relevant listing clauses for a draft |
| `report_briefing` | ADMIN | An open report, its linked conversation (same logged, open-only rule) and relevant clauses |

- Resources: `ergohub://policies` and `ergohub://policies/{slug}`, filtered by the backend for the caller.
- Prompts: check my listing, explain why I cannot, brief this report.
- Structured output with declared schemas, so the assistant renders recommendation and citation cards.
- Server instructions gain: cite policy clauses; never state a rule without one.
- Every new tool is added to `tool_policy.json` and to the MCP README, with MCP and assistant tests.
- The environment-credential fallback over HTTP is reviewed before any public deployment.
- Knowledge failures return one short tool error; other tools are unaffected.

`explain_availability` must call the same eligibility functions the write paths use (extracted from
`ProjectStateMachine`, `ApplicationService`, `ReviewService`, `ChatThreads`), never a second copy of the rules.

Example: "why can I not review this client?" → `explain_availability` returns `PROJECT_WRONG_STATE` and `REV-1.1` →
answer with the reason, the citation and the next step; if the next step is a write the role may do, a confirm card.

## 12. Recommendations

Two stages in the backend. Candidates: hard filters (state, verification, not already applied) plus semantic neighbours
of the public project or profile text (public data only; embeddings come from the knowledge service). Scoring: a
transparent weighted sum of normalised signals: semantic similarity, skill overlap, category, budget against hourly
rate, reputation, recency, recent activity. Missing signals are neutral, not zero.

- Then diversity re-ranking (MMR) and a bounded exploration share for new profiles and listings.
- Every item carries its top reasons, in Greek, derived from the signals.
- Never used: name, gender, age, photo, nationality or any proxy added for them.
- Weights are versioned configuration; every event records the ranking version.
- Users can sort by date or reputation instead, and see why an item is recommended.
- Quality: a hand-labelled set scored with nDCG@10 against two baselines (newest first, current filters).
- A learned ranker is considered only when logged events suffice for an offline comparison.

## 13. Reputation and reviews

- Score: `(m·C + Σwᵢrᵢ) / (m + Σwᵢ)`, `C` the platform mean for that role, `m` a prior weight, `wᵢ` a time decay with a
  floor. Without decay, with C=4.3 and m=5: one 5.0 review gives 4.42; twenty averaging 4.8 give 4.70.
- The UI shows the plain average and count as well; the score orders lists. A user's stars are never altered.
- Double-blind publication: a review is hidden until both sides have written or a window closes. Existing reviews stay
  visible. This changes `ReviewService`, notifications, public queries and the MCP review views.
- Abuse signals (repeated reciprocal top ratings between the same pair, bursts, near-duplicate text) create admin
  flags only.
- Comment aspects or sentiment: out of scope until there is volume to evaluate them.

## 14. Decision support and quality

- **Listing check:** deterministic rules (missing deliverable, budget or deadline, contact details in text) run in the
  backend and in the publish form; the assistant adds wording suggestions with clause citations. Advisory only.
- **Report briefing:** the model summarises, quotes messages and lists relevant clauses; no verdict is stored or
  applied. Requires the privacy policy to disclose that content goes to the LLM provider. Messages are untrusted data.
- **Admin dashboard:** unanswered questions, low-confidence topics, thumbs up/down, latency, failures, recommendation
  funnel. Real data only, with empty states.

## 15. Security and privacy

Threats the tests must cover: prompt injection through listings, messages or documents; audience leakage through
search, resources or citations; forged audience or service key; draft or future policy versions leaking; denial of
service by long queries (length and rate limits); personal data in query logs (redaction, retention); SSRF from the
service (no outbound calls at run time); unpinned model downloads.

## 16. Quality gates and operations

Proposed gates, confirmed or adjusted after the first measurement, never lowered silently:

| Measure | Gate |
|---|---|
| Golden set | at least 120 Greek questions across roles, including unanswerable and cross-role ones |
| Recall@5 | ≥ 0.90 |
| Correct abstention | ≥ 0.90 |
| Citation validity | 100 % |
| Audience leakage | 0 |
| Correct tool choice (new and old tools) | ≥ 0.90, old tools not below today's baseline |
| Retrieval p95 on CPU | ≤ 1.5 s |

Retrieval and leakage tests run in CI without an LLM. Tool-choice and answer-faithfulness evaluation needs a model and
runs on demand with a recorded report.

Operations: Compose profile for the new service, health and readiness, structured logs, metrics, backups including the
index inputs. **Risk:** moving from `postgres:15-alpine` to a pgvector image changes the C library; an existing volume
needs dump and restore (or a verified reindex) and a rollback path. Compose, Kubernetes, Ansible, CI and
Testcontainers images all need the change.

## 17. Owner decisions needed

| # | Decision | Proposal |
|---|---|---|
| 1 | Operator identity and contact in `terms` and `privacy` | Placeholders until supplied; never invented |
| 2 | Account suspension grounds and appeal time | Closed list, appeal within 14 days |
| 3 | Report handling target time | First response within 5 working days |
| 4 | Review window for double-blind | 14 days |
| 5 | Query log retention | 30 days identifiable, 180 days anonymous |
| 6 | Minimum age | 18 |
| 7 | Must users re-accept new versions | Yes for `terms` and `privacy` |
| 8 | Production LLM provider and budget | Decide before phase 7 |

## 18. Phases and acceptance

| Phase | Delivers | Done when |
|---|---|---|
| 1 | pgvector, knowledge service, policy set, capability catalogue, ingestion | Index builds from a clean database; drift and enforcement checks pass |
| 2 | Retrieval, backend API, MCP tools and resources, citations, evaluation | Gates of section 16 met; old MCP and assistant tests unchanged and green |
| 3 | Public policy pages, versions, acceptance records | A user sees current and past versions; acceptance is stored |
| 4 | Semantic search, recommendations, reputation, double-blind reviews | Beats both baselines on nDCG@10; every item explains itself |
| 5 | Listing check, report briefing | Advisory only, covered by injection tests |
| 6 | Quality dashboard, observability | Real data, empty states |
| 7 | HTTPS deployment, backups and restore drill, load and security tests | Restore proven; no open high findings |

Each phase ends with something demonstrable on :3010, E2E tests, accessibility, responsive and dark mode checks.

## 19. Left to the builder

Library choices inside the knowledge service, exact weights and thresholds (set by measurement), table indexes,
UI composition within the existing design system, and the format of the capability file.
