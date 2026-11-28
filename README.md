# ErgoHub

ErgoHub is a freelance marketplace for the Greek market. Clients publish projects, freelancers apply with a cover letter and CV, and both sides talk in real time until the work is delivered and reviewed. Administrators approve accounts and projects and handle reports.

The project started as coursework for a DevOps course at Harokopio University of Athens and has since been redesigned and extended: a Spring Boot API, a React single-page application, a role-aware AI assistant, and the deployment tooling around them.

The user interface is in Greek. Code, commit messages and the main documentation are in English.

**[Read the platform manual (PDF)](docs/ErgoHub-Manual.pdf)**: how everything works and how to try it, step by step.

ErgoHub is proprietary software. The source is public for evaluation only; see the [licence](#licence).

![ErgoHub home page](docs/screenshots/home.png)

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Ecosystem](#ecosystem)
- [Technology](#technology)
- [Getting started](#getting-started)
- [Local development](#local-development)
- [Testing](#testing)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [Security](#security)
- [Repository layout](#repository-layout)
- [Authors](#authors)
- [Licence](#licence)

## Features

**Visitors**

- Browse freelancers by category, city and keyword, with portfolios and reviews
- Browse open projects
- Register as a client or a freelancer

**Clients**

- Publish projects with budget, deadline and cover image
- Review applications, read attached CVs, accept or reject candidates
- Chat with applicants before hiring and with the hired freelancer afterwards
- Mark work as completed and leave a review

**Freelancers**

- Build a public profile with skills, hourly rate and portfolio
- Search for projects and apply with a cover letter and CV
- Follow applications and active work, with earnings and acceptance statistics
- Review clients after a completed project

**Administrators**

- Approve or revoke accounts, and approve or reject projects
- Handle user reports, including read access to the reported conversation while the report is open
- View platform statistics

**Across the platform**

- Real-time chat with read receipts over WebSocket, designed to work with more than one backend instance
- In-app notifications
- Light, dark and system themes and responsive layouts, with automated accessibility checks
- An optional AI assistant that answers from live platform data and asks for explicit confirmation before changing anything

## Screenshots

All screenshots come from a local installation filled with demo data.

| Find talent | Find work |
|---|---|
| ![Freelancer directory](docs/screenshots/find-talent.png) | ![Open projects](docs/screenshots/find-work.png) |

| Freelancer profile | Dark theme |
|---|---|
| ![Public freelancer profile](docs/screenshots/freelancer-profile.png) | ![Home page in the dark theme](docs/screenshots/home-dark.png) |

| Client dashboard | Applications |
|---|---|
| ![Client dashboard](docs/screenshots/client-dashboard.png) | ![Applications received by a client](docs/screenshots/client-applications.png) |

| Chat | Freelancer dashboard |
|---|---|
| ![Conversation between a client and a freelancer](docs/screenshots/client-messages.png) | ![Freelancer dashboard](docs/screenshots/freelancer-dashboard.png) |

**Administrator dashboard**

![Administrator dashboard](docs/screenshots/admin-dashboard.png)

## Architecture

```mermaid
flowchart LR
    browser[Browser] --> nginx["nginx<br/>React application"]
    nginx -->|REST and WebSocket| api[Spring Boot API]
    nginx -->|server-sent events| assistant["Assistant service<br/>FastAPI"]
    api --> db[(PostgreSQL)]
    api --> storage[("MinIO<br/>CVs and images")]
    api --> mail["SMTP<br/>MailHog in development"]
    assistant -->|MCP| mcp[ErgoHub MCP server]
    mcp -->|"REST with the user's token"| api
    assistant -->|conversation memory| api
    assistant --> claude[Anthropic API]
```

Design decisions worth knowing about:

- **Authorisation lives in the API.** Routes are restricted by role, and ownership rules are enforced with method security, so a client can only act on their own projects.
- **The project lifecycle is a state machine.** Invalid status transitions are rejected by the server, and a scheduled job expires overdue projects.
- **The schema is versioned with Flyway.** Migrations are in [src/main/resources/db/migration](src/main/resources/db/migration).
- **Chat is ready for several instances.** Backend instances coordinate delivery and presence through PostgreSQL, so no extra message broker is needed.
- **The assistant has no user privileges of its own.** It calls the platform with the signed-in user's token, and every change it proposes is shown as a card that the user must confirm.

More detail is in [docs/architecture.md](docs/architecture.md).

## Ecosystem

ErgoHub is developed in two repositories:

| Repository | Role |
|---|---|
| This one | The platform: API, web application, assistant service and deployment tooling |
| [ergohub-mcp](https://github.com/KonstantinosPapadogiannis/ergohub-mcp) | Model Context Protocol server that exposes platform operations as tools to the built-in assistant and to external MCP clients |

## Technology

| Area | Tools |
|---|---|
| Backend | Java 21, Spring Boot 3.4, Spring Security, JWT, Spring Data JPA, Flyway, WebSocket |
| Frontend | React 19, TypeScript and JavaScript, Vite, Redux Toolkit, React Router, Tailwind CSS 4, Radix UI |
| Assistant | Python 3.11, FastAPI, Anthropic SDK, Model Context Protocol |
| Data | PostgreSQL 15, MinIO object storage |
| Testing | JUnit 5, Testcontainers, H2, Vitest, Testing Library, Playwright, axe-core, pytest |
| Delivery | Docker, Docker Compose, Kubernetes, Ansible, Jenkins, Azure (AKS and Container Registry) |

## Getting started

The quickest way to run ErgoHub is Docker Compose. You need Git, Docker with the Compose plugin, OpenSSL, and free ports 3000, 8080, 5433, 9002, 9003, 8031 and 8032.

### 1. Clone the repository

```bash
git clone -b redesign https://github.com/KonstantinosPapadogiannis/cloud-native-freelance-platform.git
cd cloud-native-freelance-platform
```

### 2. Set the signing secret

The API refuses to start without a JWT secret of at least 32 bytes.

```bash
echo "JWT_SECRET=$(openssl rand -base64 48)" > docker/.env
```

### 3. Start the stack

```bash
docker compose -f docker/docker-compose.yml up -d --build
```

The first build downloads all dependencies and can take several minutes. The database schema is created automatically.

| Service | Address |
|---|---|
| Application | http://localhost:3000 |
| API | http://localhost:8080/api |
| MailHog (captured e-mail) | http://localhost:8032 |
| MinIO console | http://localhost:9003 |
| PostgreSQL | localhost:5433 |

### 4. Create the first administrator

New accounts must be approved by an administrator before they can use the platform, so create one first. Register an account named `admin` at http://localhost:3000/register with any role and a password of at least eight characters, then promote it:

```bash
docker compose -f docker/docker-compose.yml exec postgres \
  psql -U freelancer_user -d freelancer_db \
  -c "UPDATE users SET role = 'ADMIN', is_verified = true WHERE username = 'admin';"
```

Sign in as `admin`. From the users page you can approve the client and freelancer accounts you register next.

### 5. Try the full flow

1. Register one client and one freelancer, and approve both as the administrator.
2. As the client, publish a project. Approve it as the administrator.
3. As the freelancer, complete your profile and apply to the project.
4. As the client, open a conversation, accept the application and later mark the project as completed.
5. Leave a review from both sides.

### Stopping

```bash
docker compose -f docker/docker-compose.yml down       # keeps the data
docker compose -f docker/docker-compose.yml down -v    # deletes the data
```

### Optional: AI assistant

The assistant button is visible in the interface, but it answers only when the `assistant` Compose profile is running. The profile needs the [ErgoHub MCP server](https://github.com/KonstantinosPapadogiannis/ergohub-mcp), cloned next to this repository in a folder named `ergohub-mcp`, and an Anthropic API key. Without it, everything else works normally.

```bash
git clone https://github.com/KonstantinosPapadogiannis/ergohub-mcp.git ../ergohub-mcp
cat >> docker/.env <<EOF
ANTHROPIC_API_KEY=your-key
ASSISTANT_INTERNAL_KEY=$(openssl rand -hex 32)
EOF
docker compose -f docker/docker-compose.yml --profile assistant up -d --build
```

## Local development

For hot reload, run only the infrastructure in containers and the applications on your machine. You need Java 21 and Node.js 22.

Backend, on port 8088 (`docker/.env` must exist, as described above):

```bash
docker compose -f docker/docker-compose.yml up -d postgres minio mailhog

export JWT_SECRET=$(openssl rand -base64 48)
export MAIL_USERNAME= MAIL_PASSWORD=
export SPRING_PROFILES_ACTIVE=dev SERVER_PORT=8088
export SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5433/freelancer_db
export MINIO_ENDPOINT=http://localhost:9002
export SPRING_MAIL_HOST=localhost SPRING_MAIL_PORT=8031
./mvnw spring-boot:run
```

Frontend, in a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

Vite prints the address of the development server and forwards `/api` to port 8088. To point it elsewhere, set `API_PROXY_TARGET`.

## Testing

| Suite | Command | Notes |
|---|---|---|
| Backend unit and integration tests | `./mvnw test` | Docker must be running for the Testcontainers tests |
| Frontend unit and integration tests | `cd frontend && npx vitest run` | |
| Type check and lint | `cd frontend && npm run typecheck && npm run lint` | |
| Assistant tests | `cd assistant && pip install -e ".[dev]" && pytest` | Python 3.11 or newer, in a virtual environment |
| End-to-end, accessibility and visual tests | `cd frontend && npm run e2e` | See [frontend/README.md](frontend/README.md) for the required setup |

As of November 2026, all 659 backend, 577 frontend and 206 assistant tests pass.

## Configuration

Docker Compose reads variables from `docker/.env`. The defaults are intended for local use only.

| Variable | Required | Purpose |
|---|---|---|
| `JWT_SECRET` | Yes | Signs authentication tokens, at least 32 bytes |
| `POSTGRES_PASSWORD`, `SPRING_DATASOURCE_PASSWORD` | No | Database password; set both to the same value |
| `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` | No | Object storage administrator |
| `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` | No | Credentials the API uses; must match the two above |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | No | Sender account when a real SMTP server is used |
| `APP_BASE_URL` | No | Public address of the frontend, used in email links |
| `APP_MAIL_FROM` | No | Sender of the emails; Gmail replaces it with the signed-in account unless it is a registered alias |
| `ANTHROPIC_API_KEY` | Assistant only | Access to the language model |
| `ASSISTANT_INTERNAL_KEY` | Assistant only | Shared key between the assistant and the API |

The API accepts browser requests only from the origins listed in its security configuration (`http://localhost:3000` and the original public domain). Add yours there if you serve the application from another address.

## Deployment

The repository includes the delivery tooling built for the project:

| Folder | Contents |
|---|---|
| [docker](docker/README.md) | Dockerfiles, the Compose stack and the nginx configuration |
| [kubernetes](kubernetes/README.md) | Manifests for the application, data services and ingress with TLS |
| [ansible](ansible/README.md) | Playbooks for Docker, Kubernetes, Minikube and Azure |
| [jenkins](jenkins/README.md) | Build, test and deploy pipelines for backend and frontend |
| [azure](azure/README.md) | Script for deploying to Azure Kubernetes Service |

The Kubernetes, Ansible, Jenkins and Azure files refer to a specific container registry, cluster and domain. Replace those names with your own before using them. They have not been run against a live cluster since the redesign, and there is no public deployment at the moment.

## Security

- Passwords are stored as BCrypt hashes, and sessions use signed JSON Web Tokens.
- Accounts and projects require administrator approval.
- Chat, applications, CVs and project actions are checked against ownership, not only role.
- The WebSocket connection authenticates with its first message and rejects unknown origins.
- Secrets are supplied through the environment. [kubernetes/secret.example.yml](kubernetes/secret.example.yml) shows the expected shape for Kubernetes.

The default Compose configuration is a development setup: it uses placeholder passwords, exposes service ports and captures e-mail with MailHog. Do not expose it to the internet as it is.

## Repository layout

```text
src/            Spring Boot API (Java 21)
frontend/       React application, unit tests and Playwright suites
assistant/      FastAPI assistant service
docker/         Dockerfiles and Docker Compose
kubernetes/     Kubernetes manifests
ansible/        Ansible playbooks
jenkins/        Jenkins pipelines
azure/          Azure deployment script
design/         Design references for the redesign
docs/           Manual, architecture, user guide, screenshots and working notes
```

## Authors

ErgoHub began in 2025 as the work of Team 49 for the course "Basic Concepts and Tools of DevOps" (DIT250) at the Department of Informatics and Telematics, Harokopio University of Athens:

- [Konstantinos Papadogiannis](https://github.com/KonstantinosPapadogiannis)
- [Anastasiia Zervas](https://github.com/naasssssty)

The later redesign is maintained by Konstantinos Papadogiannis.

## Licence

Copyright (c) 2025-2026 Konstantinos Papadogiannis and Anastasiia Zervas. All rights reserved.

**This is not open-source software.** The repository is public so that employers and clients can assess the work. You may read the code and run an unmodified copy privately, with test data, for that purpose. Copying, modifying, redistributing, deploying or reusing any part of it, including in coursework or a portfolio, and using it to train AI models, requires the written permission of both authors. The full terms and contact details are in [LICENSE](LICENSE).

