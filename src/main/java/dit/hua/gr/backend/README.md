# Backend

The ErgoHub API, built with Spring Boot 3.4 on Java 21.

## Packages

| Package | Responsibility |
|---|---|
| `controller` | REST endpoints |
| `service` | Business rules, chat delivery, scheduled jobs, files and e-mail |
| `repository` | Spring Data JPA repositories |
| `model` | Entities and enums |
| `dto` | Request and response objects |
| `security` | Ownership checks used by method security |
| `filter` | JWT authentication filter |
| `oauth` | Google, GitHub and Microsoft: provider configuration, code exchange, id_token verification and cookies |
| `config` | Security, WebSocket, storage and startup configuration |
| `exception` | Error codes and the global error handler |

## Main endpoints

All paths start with `/api`. The controllers are the authoritative reference.

| Area | Paths | Access |
|---|---|---|
| Authentication | `/register`, `/login` | Anyone |
| Password reset | `/password/forgot`, `/password/reset` | Anyone |
| Provider sign-in | `/public/auth/providers`, `/oauth/{provider}/start`, `/oauth/{provider}/callback`, `/oauth/session`, `/oauth/register` | Anyone |
| Sessions | `/session`, `/session/activity`, `/logout` | Signed in |
| Account security | `/account/security`, `/account/identities/{provider}` | Signed in; changes need a recent sign-in and are closed to administrators |
| Public directory | `/public/freelancers`, `/public/projects`, `/public/categories`, `/public/stats` | Anyone |
| Projects and applications | `/project/**`, `/projects/{id}/applications`, `/application/{id}/**` | Signed in, by role and ownership |
| Own data | `/me/**` | Signed in |
| Chat | `/chat/{projectId}/**`, `/conversations`, WebSocket `/ws/chat` | Conversation participants |
| Notifications and reports | `/notifications`, `/report` | Signed in |
| Reviews | `/projects/{id}/reviews` | Signed in, subject to project rules |
| Administration | `/admin/**`, `/user/**`, `/mail/**` | Administrators |
| Assistant memory | `/assistant/**` | Signed in; writes also need the internal key |

Public project lists are paged and return `items`, `page`, `size`, `total` and `totalPages`.

## Provider sign-in

A provider appears only when `OAUTH_<PROVIDER>_CLIENT_ID` and `OAUTH_<PROVIDER>_CLIENT_SECRET` are set (`GOOGLE`, `GITHUB`, `MICROSOFT`). The redirect URI to register is `<app.base-url>/api/oauth/<provider>/callback`. Accounts are never joined because their emails match; a signed-in user adds a provider from account security.

## Project lifecycle

`ProjectStateMachine` is the only place that changes a project's status.

| From | To | Who |
|---|---|---|
| Pending | Approved or denied | Administrator, with a reason |
| Denied | Pending | Owner |
| Approved | In progress | Owner |
| In progress | Completed | Owner, assigned freelancer or administrator |
| Pending or approved | Expired | Scheduled job, once the deadline has passed |

## Database

Flyway migrations are in `src/main/resources/db/migration`. `V1__baseline.sql` creates the base schema on an empty database; databases that already existed are baselined at version 1. Hibernate runs with `ddl-auto=validate`: it checks the schema at startup and never changes it, so every schema change needs a migration.

## Running and testing

Environment variables and the local run command are in the [main README](../../../../../../../README.md#local-development).

```bash
./mvnw test                                   # all tests; Docker is needed for Testcontainers
./mvnw test -Dtest=ProjectStateMachineTest    # one class
```

Uploads are limited to 5 MB per image.
