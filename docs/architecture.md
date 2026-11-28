# Architecture

## Components

```mermaid
flowchart LR
    browser[Browser] --> nginx["nginx and React application"]
    nginx -->|"/api and WebSocket"| api[Spring Boot API]
    nginx -->|"/assistant"| assistant[Assistant service]
    api --> db[(PostgreSQL)]
    api --> storage[(MinIO)]
    api --> mail[SMTP]
    assistant --> mcp[MCP server]
    assistant --> model[Anthropic API]
    assistant --> api
    mcp --> api
```

| Component | Responsibility |
|---|---|
| Web application | Public pages and the client, freelancer and administrator areas |
| API | All business rules and authorisation |
| PostgreSQL | Relational data, assistant memory and chat coordination between instances |
| MinIO | CVs and images |
| SMTP server | Outgoing e-mail; MailHog in development |
| Assistant service | Conversation with the language model and confirmation of actions |
| MCP server | Exposes platform operations to the assistant as tools; separate repository |

## Authentication and authorisation

- Sign-in returns a JSON Web Token. The API is stateless and reads the token on every request.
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

## Assistant

The browser sends a message to the assistant service, which streams the answer back as server-sent events. The assistant calls platform operations through the MCP server, using the signed-in user's token, so it can never do more than the user. Operations that change data are first shown as a confirmation card; the pending action expires after 15 minutes. Conversations are kept for 90 days and action records for 365 days. Writing to this memory requires a key shared only between the assistant and the API.

## Delivery

The repository contains Docker images and a Compose stack, Kubernetes manifests, Ansible playbooks, Jenkins pipelines and an Azure deployment script. Only the Compose stack is verified against the current version of the application.
