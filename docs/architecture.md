# Architecture

## Components

```mermaid
flowchart LR
    browser[Browser] --> nginx["nginx and React application"]
    nginx -->|"/api and WebSocket"| api[Spring Boot API]
    nginx -->|"/assistant"| assistant[Assistant service]
    api --> db[("PostgreSQL with pgvector")]
    api --> storage[(MinIO)]
    api --> mail[SMTP]
    api -->|"index and search"| knowledge["Knowledge service (optional)"]
    knowledge --> db
    assistant --> mcp[MCP server]
    assistant --> model["Claude: Anthropic API or Claude Code"]
    assistant --> api
    mcp --> api
```

| Component | Responsibility |
|---|---|
| Web application | Public pages and the client, freelancer and administrator areas |
| API | All business rules and authorisation |
| PostgreSQL | Relational data, assistant memory, chat coordination between instances and the search index of the platform texts |
| MinIO | CVs and images |
| SMTP server | Outgoing e-mail; MailHog in development |
| Assistant service | Conversation with the language model and confirmation of actions |
| MCP server | Exposes platform operations to the assistant as tools; separate repository |
| Knowledge service | Indexes the platform texts and answers the API's search requests; optional |

## Authentication and authorisation

- Every successful sign-in, with a password, an external provider or a passkey, creates a session on the server and returns a JSON Web Token that carries the session identifier. The API checks both on every request, so sign-out, inactivity and a password reset end access.
- Passwords are hashed with BCrypt.
- URL rules restrict areas by role. Ownership rules, such as who may read a CV or a conversation, are enforced with method security through `AccessService`.
- New accounts wait for administrator approval.
- Authentication and authorisation failures return the same structured error format as other API errors.

## Project lifecycle

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Approved: administrator
    Pending --> Denied: administrator
    Denied --> Pending: owner resubmits
    Approved --> InProgress: owner
    InProgress --> Completed
    Pending --> Expired: deadline passed
    Approved --> Expired: deadline passed
    Completed --> [*]
    Expired --> [*]
```

Approval and rejection require a reason. A scheduled job runs hourly and expires overdue projects.

## Chat

A conversation belongs to a project and one freelancer, which lets a client talk to several applicants separately. The browser opens a WebSocket at `/api/ws/chat` and authenticates with its first frame, because browsers cannot attach an authorisation header to a WebSocket request. The server checks the origin of the connection. When several API instances run, they coordinate delivery and presence through PostgreSQL.

An administrator can read a conversation only through a report that refers to it, while that report is open.

## Data and files

The schema is versioned with Flyway. Files are stored in MinIO, and access to private files such as CVs goes through the API, which checks permissions first.

## Policies

Each policy version is a Markdown file in [policies/](policies/). At start-up the API loads the published versions into the database and compares each file with the SHA-256 hash recorded in `policies.lock`; if a published file has changed, the API refuses to start. Every clause has a permanent number and a tag: enforced by the platform, an obligation of users or a commitment of ErgoHub. Visitors can read the public policies; signed-in users also see those of their role. The file format is described in [policies/README.md](policies/README.md).

## Assistant

The browser sends a message to the assistant service, which streams the answer back as server-sent events. The model is reached through the Anthropic API or, on a developer's own computer, through Claude Code. The assistant calls platform operations through the MCP server with the signed-in user's token, so it can never do more than the user. Operations that change data are first shown as a confirmation card; the pending action expires after 15 minutes. The API stores the conversations, and only their owner can open them. Conversations are kept for 90 days after their last activity and action records for 365 days. Writing to this memory requires a key shared only between the assistant and the API.

## Knowledge search

For questions about the rules and about how the platform works, the assistant searches ErgoHub's own texts before it answers.

```mermaid
sequenceDiagram
    participant S as Assistant service
    participant M as MCP server
    participant A as API
    participant K as Knowledge service
    participant D as PostgreSQL
    S->>M: search_knowledge
    M->>A: POST /api/knowledge/search with the user's token
    A->>K: Question, audiences of the role, today's date
    K->>D: Nearest passages those audiences may read on that date
    D->>K: Passages
    K->>A: Passages, or insufficient_evidence
    A->>M: Result
    M->>S: Result
```

- **Indexing.** The policies, the help pages in [help/](help/) and the capability catalogue in [capabilities/](capabilities/) are packaged into the application when it is built. At start-up, and on `POST /api/admin/knowledge/reindex`, the API sends them to the knowledge service. The service splits them into passages, computes embeddings with BGE-M3 on the CPU and stores them in the `knowledge` schema. A new index replaces the active one only when it is complete.
- **Permissions.** The API turns the caller's role into audiences, using [capabilities/audiences.json](capabilities/audiences.json), and sends them with today's date in Greece. Both are conditions of the database query, so a passage the caller may not read never leaves the database.
- **Ranking and abstention.** Passages are ordered by how close their meaning is to the question, and a clause named by its number comes first. If nothing is close enough, the answer is `insufficient_evidence`, unless the question names a clause that the caller may read. The search is exact, without a vector index, and the service uses no reranker.
- **Measured quality.** On the 139 Greek development questions, measured on 4 December 2026, Recall@5 was 0.631. The app asks for 10 passages and deploys no similarity floor: a floor of 0.4832 refused 1 of the 29 questions that should get no answer and 3 of the 110 that should be answered, and at k=10 it cut two correct answers (false abstention 0.100 without it, 0.118 with it). On the frozen test split Recall@5 was 0.633. Whether the assistant abstains is left to its instruction and was measured at the answer level in the phase 2 gates report: abstention 1.000 and false abstention 0.135 on the test split, citation validity 100 %. The gates for Recall@5 and false abstention are not met. The record is [calibration.json](../knowledge/eval/calibration.json).
- **Citations.** After a rule tool the assistant sends the clauses the tools returned and the answer names, each with a link to the exact version of the policy. A clause the model cites without having received it is dropped and counted, and an answer that used a rule tool without any cited clause is marked in the audit line.
- **Isolation.** The service has its own database role, limited to the `knowledge` schema. It publishes no port, requires a shared key for indexing and search, and makes no outbound calls at run time; the model weights are downloaded when its image is built.
- **Failure.** The platform does not depend on the service. While it is switched off or unreachable, the search endpoint answers 503 and everything else works.

## Delivery

The repository contains Docker images and a Compose stack, Kubernetes manifests, Ansible playbooks, Jenkins pipelines and an Azure deployment script. Only the Compose stack is verified against the current version of the application, and only it runs the knowledge service, under the `knowledge` profile.
