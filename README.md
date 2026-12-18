# ErgoHub

ErgoHub is a freelance marketplace for the Greek market. Clients publish projects, freelancers apply with a cover letter and CV, and both sides talk in real time until the work is delivered and reviewed. Administrators approve accounts and projects and handle reports.

The project started as coursework for a DevOps course at Harokopio University of Athens and has since been redesigned and extended: a Spring Boot API, a React single-page application, a role-aware AI assistant that can answer from the platform's own texts, and the deployment tooling around them.

The user interface, the platform policies and the help pages are in Greek. Code, commit messages and the main documentation are in English.

**[Read the platform manual (PDF)](docs/ErgoHub-Manual.pdf)**: how everything works and how to try it, step by step.

ErgoHub is proprietary software. The source is public for evaluation only; see the [licence](#licence).

![ErgoHub home page](docs/screenshots/home.png)

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Sign-in and account security](#sign-in-and-account-security)
- [Assistant and knowledge search](#assistant-and-knowledge-search)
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
- Register as a client or a freelancer, with a password or through Google, GitHub or Microsoft
- Read the sign-in help page: methods, passkeys, automatic sign-out and account recovery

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

- Sign in with a password, an external provider or a passkey, and manage them on the account security page
- Password reset by e-mail, and automatic sign-out after a period without activity
- Real-time chat with read receipts over WebSocket, designed to work with more than one backend instance
- In-app notifications
- Light, dark and system themes and responsive layouts, with automated accessibility checks
- Versioned platform policies on their own pages, where signed-in users also see the policies of their role
- An optional AI assistant that answers from live platform data and asks for explicit confirmation before changing anything
- Optional voice mode for the assistant: speak a question and hear the answer, with confirmations still made only by a button
- Optional knowledge search over the policies, the help pages and the list of platform capabilities, so that the assistant answers questions about rules from ErgoHub's own texts and names the source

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
    api --> db[("PostgreSQL<br/>with pgvector")]
    api --> storage[("MinIO<br/>CVs and images")]
    api --> mail["SMTP<br/>MailHog in development"]
    api -->|index and search| knowledge["Knowledge service<br/>FastAPI, bge-m3"]
    knowledge --> db
    assistant -->|MCP| mcp[ErgoHub MCP server]
    mcp -->|"REST with the user's token"| api
    assistant -->|conversation memory| api
    browser -.->|"speech to text, one-time token"| eleven["ElevenLabs<br/>optional voice mode"]
    api -.->|"text to speech, key stays here"| eleven
    assistant --> claude["Claude<br/>Anthropic API or Claude Code"]
```

The knowledge service is optional and has its own Compose profile. Voice mode is optional too: the dashed lines exist only when it is switched on.

Design decisions worth knowing about:

- **Authorisation lives in the API.** Routes are restricted by role, and ownership rules are enforced with method security, so a client can only act on their own projects.
- **The project lifecycle is a state machine.** Invalid status transitions are rejected by the server, and a scheduled job expires overdue projects.
- **The schema is versioned with Flyway.** Migrations are in [src/main/resources/db/migration](src/main/resources/db/migration).
- **Chat is ready for several instances.** Backend instances coordinate delivery and presence through PostgreSQL, so no extra message broker is needed.
- **The assistant has no user privileges of its own.** It calls the platform with the signed-in user's token, and every change it proposes is shown as a card that the user must confirm.
- **Search follows the permissions of the API.** The API decides which texts a caller may read, and the knowledge service applies that filter inside its database queries.

More detail is in [docs/architecture.md](docs/architecture.md).

## Sign-in and account security

ErgoHub offers three ways to sign in. All of them end in the same place: a server-side session that the API checks on every request.

| Method | What the user does | What ErgoHub stores |
|---|---|---|
| Password | Types a username and password | A BCrypt hash of the password |
| Google, GitHub or Microsoft | Confirms the identity at the provider | The provider's permanent identifier of the account |
| Passkey | Confirms with a fingerprint, face or device PIN | A public key |

### One session model

A successful sign-in creates a row in `auth_sessions` and issues a JSON Web Token that carries the session identifier. A valid signature is therefore not enough: the session must also be alive.

- A session ends on sign-out, after 30 minutes without activity (configurable) and after 24 hours at most. A password reset ends every session of the account. Removing a provider or passkey ends the other sessions that were opened with it.
- Only real use of the keyboard, mouse, touch screen or scrolling keeps it alive. Automatic requests such as notification polling do not, so a forgotten open tab still expires.
- A dialog counts down before the idle limit, and tabs share activity and sign-out. A chat WebSocket whose session has ended is closed within seconds.

### Password

**What it is.** The classic method: a username chosen at registration and a password of at least 8 characters.

**How it works.** The API compares the password with the stored BCrypt hash and starts a session. A password is set or changed through a link sent to the account's e-mail address, also from the account security page.

One client address may send 20 wrong usernames or passwords in ten minutes (configurable). After that every password sign-in from it is refused until the window passes, with the same answer whether the account exists or not. Successful sign-ins do not count.

### Sign-in with an external provider

**What it is.** With OAuth 2.0, and OpenID Connect on top of it for Google and Microsoft, the provider confirms who the user is. ErgoHub never sees the user's password at that provider.

**How it works.** ErgoHub uses the authorisation code flow with PKCE, handled entirely by the API:

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as ErgoHub API
    participant P as Provider
    B->>A: GET /api/oauth/{provider}/start
    A->>B: Redirect with state and PKCE challenge (plus nonce for OpenID Connect), sets a cookie
    B->>P: Sign in and consent
    P->>B: Redirect with an authorisation code
    B->>A: GET /api/oauth/{provider}/callback
    A->>P: Exchange the code, sending the PKCE verifier and client secret
    P->>A: ID token or access token
    A->>B: Redirect, with a one-time ticket in a cookie
    B->>A: POST /api/oauth/session
    A->>B: Session token, or the sign-up form for a new person
```

- `state` is stored as a hash, works once, expires in 10 minutes and is bound to the browser that started the flow through an `HttpOnly` cookie. This stops a forged or replayed callback.
- PKCE makes an intercepted authorisation code useless without the verifier, which never reaches the browser.
- Google and Microsoft ID tokens are verified against the provider's published keys: RS256 signature, issuer, audience, expiry and nonce. GitHub has no ID token, so the account is read from its API.
- The session token is never put in a URL. The browser exchanges a ticket that lives for one minute.

**Accounts.** A person is recognised only by the provider's permanent identifier, never by e-mail address. If an unknown provider account arrives with the address of an existing user, the two are not linked: the user signs in the usual way and adds the provider from the account security page. A new person picks a username and a role and then waits for approval like everyone else. A verified address is locked in the form. Microsoft addresses are never treated as verified, because a tenant administrator can set them freely. An account that is not yet approved gets no session. Administrators cannot use external providers, so a stolen third-party account does not open the administration; they can use passkeys.

### Passkeys

**What it is.** A passkey is a WebAuthn credential: a key pair created for this site by the user's computer, phone or security key. The server receives only the public key, so a copy of the database contains nothing that can sign in, and the browser will not use the passkey on a look-alike domain, which defeats phishing.

**How it works.** Both ceremonies are a challenge and a signed answer:

1. **Adding.** A signed-in user asks for options. The API creates a random challenge, the device verifies the user and creates the key pair, and the API validates the answer and saves the public key with a name chosen by the user.
2. **Signing in.** No username is typed. The API sends a new challenge, the user picks a passkey and unlocks it, and the device signs the challenge. The API finds the account from the credential, checks the signature, origin, relying party and user verification, and starts a session.

- Adding a passkey requires a recent sign-in. Accounts that are not yet approved cannot sign in with one.
- Credentials are discoverable and user verification is required, so one gesture proves both possession of the device and who is using it.
- Each challenge works once and expires after 5 minutes.
- The account is locked while a sign-in is checked, so a simultaneous removal or password reset cannot leave a session behind.
- The implementation uses Spring Security's WebAuthn support with webauthn4j, behind the application's own endpoints, so a passkey sign-in ends in the same session and reports errors in the same form as the other methods. The sign-in endpoints are rate limited per client address.

### Managing and recovering access

- The account security page lists the password, linked providers and passkeys. Adding or removing a provider or passkey requires a sign-in from the last 10 minutes and sends a notification e-mail. The last remaining method cannot be removed. Passkeys can also be renamed.
- A reset link sent by e-mail works once, for 30 minutes; only the newest one counts and at most three are sent per hour for an account. It also sets the first password of an account created through a provider.
- If such an account never had a password and its address was never verified, setting the first password this way removes its providers and passkeys. Someone who registered with another person's address loses access when the owner of the address takes the account.
- Public sign-in and recovery forms do not reveal whether an account exists. Sign-up does say when a username or address is taken, and is rate limited per client address.

A Greek help page at `/help/sign-in` explains all of this to users. The automated tests use a stand-in provider and the virtual authenticator of Chromium, so they need no real credentials.

### Names

Usernames, client display names and freelancer profile names appear in place of one another, so no new name may read the same as a name another account already goes by. Names are compared through a key (`NameKeys`, built on ICU4J) that ignores case, accents, invisible characters, spacing and letters that look alike across alphabets, following the confusable skeletons of Unicode TR #39. With `admin` taken, `Admin` and `аdmin` (Cyrillic а) are refused; with «Ελένη Μάρκου» taken, so are «ΕΛΕΝΗ ΜΑΡΚΟΥ» and the same capitals typed with Latin letters. Names that are spelled the same in another alphabet count as the same, for example «Άννα» and `anna`.

A word that mixes alphabets, such as a Latin i inside a Greek name, is refused; a name may still have words in different alphabets («Γιώργος Smith»). Names from before these checks stay as they are, clashes included, and are not checked again while they are left unchanged. The keys are stored next to the names (migration V27) and must be computed again after an ICU upgrade.

## Assistant and knowledge search

The assistant is a chat panel inside the application. It reaches the platform through the [ErgoHub MCP server](https://github.com/KonstantinosPapadogiannis/ergohub-mcp) with the signed-in user's own token, so the API decides what it may see and do.

![The assistant answering a question about how the platform works and naming the source](docs/screenshots/assistant-answer.png)

### Answers from ErgoHub's own texts

Questions about the rules and about how the platform works are answered with retrieval-augmented generation (RAG): the assistant first searches ErgoHub's texts, then answers from the passages it gets back.

```mermaid
flowchart LR
    texts["Policies, help pages and<br/>capability catalogue"] -->|packaged with| api[Spring Boot API]
    api -->|index at start-up| knowledge["Knowledge service<br/>FastAPI, bge-m3"]
    knowledge --> db[("PostgreSQL<br/>pgvector")]
    assistant[Assistant] -->|search_knowledge| mcp[ErgoHub MCP server]
    mcp -->|search with the user's token| api
    api -->|query, audiences and date| knowledge
```

1. **Indexing.** When the API starts, it sends the knowledge service every published policy version, the help pages and the catalogue of what the platform can do. The service splits them into passages (policies by clause, help pages by section, the catalogue by entry), computes embeddings with the [BGE-M3](https://huggingface.co/BAAI/bge-m3) model and stores them in PostgreSQL with pgvector. The model runs inside the service, so indexing and search call no external API. A new index is built beside the active one and replaces it only when it is complete. An administrator can rebuild it with `POST /api/admin/knowledge/reindex`.
2. **Permissions and dates.** The API derives the audiences a caller may read from their role and passes them with today's date in Greece. Both are part of the database query, so a passage the caller may not read, or a policy version that is not in force, never leaves the database.
3. **Ranking.** Passages are ordered by how close their meaning is to the question, and a clause named by its number, such as `REV-1.1`, comes first. A search returns up to five passages from the policies and help pages, followed by up to two catalogue entries.
4. **Answering.** The assistant is instructed to answer only from the returned passages and to name the source: the policy clause, or the title of the page.
5. **Saying when it does not know.** The assistant is instructed to say that it did not find the answer in ErgoHub's texts when the passages do not contain it, or when the search returns `insufficient_evidence` because nothing is close to the question. The similarity floor behind that result stops only clearly unrelated questions; [the measured figures](docs/architecture.md#knowledge-search) are low and the instructed behaviour is not measured.

| Caller | Texts the search may return |
|---|---|
| Client | Public, signed-in and client texts |
| Freelancer | Public, signed-in and freelancer texts |
| Administrator | Public, signed-in and administrator texts |

The signed-in search endpoint is `POST /api/knowledge/search`; the MCP tool `search_knowledge` calls it, so external MCP clients get the same filtering.

### Versioned policies

The policies in [docs/policies](docs/policies) are versioned. Every clause has a permanent number and says whether the platform enforces it, asks it of users or commits ErgoHub to it. A published version never changes: the API refuses to start when its file no longer matches the recorded SHA-256 hash, so a change means a new version with its own effective date. The pages under `/policies` show each policy and its versions. The texts have not had a legal review yet, and their pages mark them as drafts.

### Conversations and confirmation

![The assistant asking for confirmation before it changes anything](docs/screenshots/assistant-confirm.png)

- A change is never made directly. The assistant proposes it as a card with its details, and it is carried out only if the user confirms within 15 minutes.
- Every user has their own conversations, stored by the API. To anyone else, a conversation does not exist.
- Signing in starts a new chat. Earlier conversations stay in the history.
- Conversations are deleted 90 days after their last activity, and the record of proposed actions after one year.

### Voice mode

![The assistant panel with voice on: the speaker toggle, the line that says whose turn it is, the text-only link and the microphone button](docs/screenshots/voice-panel.png)

With voice mode on, the person using the assistant can speak a question and hear the answer. It is an add-on to the chat panel, not a second assistant: a spoken question goes through exactly the same request as a typed one, so the permissions, the knowledge search and the confirmation cards are the same.

- **Switched on twice, off by default.** The frontend must be built with `VITE_VOICE_ENABLED=true`, and the API needs `APP_VOICE_ENABLED=true`. With the build switch off, the voice code is not in the bundle at all. Only users named in `APP_VOICE_ALLOWED_USERS` see voice; visitors never do.
- **Speech to text** runs in the browser. The API issues a single-use token (`POST /api/voice/stt-token`), and the browser streams microphone audio straight to the ElevenLabs realtime speech-to-text service with it. The API key never leaves the server.
- **Text to speech** goes through the API (`POST /api/voice/speech`). The assistant's answer is cut into sentences and spoken as it arrives, and the browser plays the audio in a queue. Code, tables and sources are not read out; the assistant says that they are on screen.
- **Barge-in.** Pressing the microphone while the assistant speaks stops it at once. The microphone never opens by itself.
- **Unclear speech.** A clean transcript is sent immediately. A doubtful one is placed in the text field, so the user can check it and press send.
- **Confirmations stay on the button.** The voice layer has no way to confirm an action. Saying "yes" does nothing; the card must be pressed.
- **What leaves the platform.** The microphone audio and the text that is spoken go to ElevenLabs, and the user agrees to this once, before the microphone is first used. ElevenLabs keeps a history of requests on its own plans, which the account owner can delete from the ElevenLabs dashboard. ErgoHub stores no audio and keeps no cache of it.
- **Cost control.** The API reads the account balance and refuses speech when it falls below a reserve of 10,000 credits or cannot be read. Spoken characters are also limited per user and per day (`APP_VOICE_DAILY_CHARS_PER_USER`, `APP_VOICE_DAILY_CHARS_TOTAL`, counted in Athens time), and so are the speech-to-text tokens of each user (`APP_VOICE_DAILY_STT_TOKENS_PER_USER`).
- **Failure is quiet.** If ElevenLabs is unreachable or the credits run out, the chat keeps working as text.

How to switch it on is described in [Optional: voice mode](#optional-voice-mode). The diagrams (container view, one spoken turn, the states of the voice layer and the modules involved) are in the [manual](docs/ErgoHub-Manual.pdf).

## Ecosystem

ErgoHub is developed in two repositories:

| Repository | Role |
|---|---|
| This one | The platform: API, web application, assistant service, knowledge service and deployment tooling |
| [ergohub-mcp](https://github.com/KonstantinosPapadogiannis/ergohub-mcp) | Model Context Protocol server that exposes platform operations as tools to the built-in assistant and to external MCP clients |

## Technology

| Area | Tools |
|---|---|
| Backend | Java 21, Spring Boot 3.4, Spring Security, JWT, OAuth 2.0 and OpenID Connect, WebAuthn (webauthn4j), Spring Data JPA, Flyway, WebSocket |
| Frontend | React 19, TypeScript and JavaScript, Vite, Redux Toolkit, React Router, Tailwind CSS 4, Radix UI |
| Assistant | Python 3.11, FastAPI, Anthropic SDK, Model Context Protocol |
| Knowledge search | Python 3.11, FastAPI, ONNX Runtime, BGE-M3 embeddings, pgvector |
| Data | PostgreSQL 15 with pgvector, MinIO object storage |
| Testing | JUnit 5, Testcontainers, H2, Vitest, Testing Library, Playwright, axe-core, pytest |
| Delivery | Docker, Docker Compose, Kubernetes, Ansible, Jenkins, Azure (AKS and Container Registry) |

## Getting started

The quickest way to run ErgoHub is Docker Compose. You need Git, Docker with the Compose plugin, OpenSSL, and free ports 3000, 8080, 5433, 9002, 9003, 8031 and 8032.

**Want to see it with data straight away?** One script does steps 2 to 4 and fills the platform with a ready-made demo marketplace. It also needs Python 3.10 or newer. Jump to [the shortcut](#shortcut-the-demo-marketplace); otherwise follow the steps below to start empty.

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

**Updating an existing installation.** The database moved from `postgres:15-alpine` to the pgvector image, on a new volume. To keep the data of an installation made before this change, follow [the move runbook](docs/runbooks/pgvector-move.md) before starting the new stack; otherwise it starts with an empty database.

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

### Shortcut: the demo marketplace

An empty platform shows little. One script starts the stack and fills it with the same demo marketplace as in the screenshots: 18 clients, 10 freelancers with portfolios, 61 projects with posters (42 completed, 5 in progress, 12 open, 2 awaiting approval), 86 applications, chat messages and 79 reviews. It replaces steps 2 to 4, so use it on a fresh clone.

```bash
python3 scripts/dev/demo.py
```

It needs Python 3.10 or newer and Docker with the Compose plugin, nothing else. The script:

1. downloads the demo images (14 MB) from the [`demo-assets-v1` release](https://github.com/KonstantinosPapadogiannis/cloud-native-freelance-platform/releases/tag/demo-assets-v1) and checks their SHA-256 checksum;
2. creates the signing secret and starts the stack, with the sign-up and sign-in limits raised for the seeding;
3. creates the administrator `admin` with a random password;
4. creates every account, profile, project, application, message and review through the public API, as a user would, and then spreads their dates over the past months;
5. compares the result with the seed data and fails if anything differs.

At the end it prints the passwords and saves them in `docker/demo.env`, which Git ignores. The 28 demo accounts share one password. To sign in as a client use `panagiotis_karras`, as a freelancer `sofia_milioti`; the other usernames are listed in [scripts/dev/seed_history.py](scripts/dev/seed_history.py). Running the script again creates only what is missing.

If the download is blocked, fetch `ergohub-demo-assets-v1.zip` from the release in a browser and run `python3 scripts/dev/demo.py --assets-zip <file>`. If you already created an administrator by hand, set `ADMIN_USER` and `ADMIN_PASS` to it first. Details and the individual scripts are in [scripts/dev/README.md](scripts/dev/README.md).

Every person and business in the data is fictional. The portraits and some posters were generated with AI; the other posters, the logos and the portfolio images were drawn with code. Use the images only to run the demo, as the [licence](LICENSE) says.

### Stopping

```bash
docker compose -f docker/docker-compose.yml down       # keeps the data
docker compose -f docker/docker-compose.yml down -v    # deletes the data
```

### Optional: sign-in with Google, GitHub or Microsoft

Password and passkey sign-in work out of the box. A provider button appears only when both the client ID and the client secret of that provider are set. Register an application with the provider, use `<APP_BASE_URL>/api/oauth/<provider>/callback` as its redirect URI (for a local installation, `http://localhost:3000/api/oauth/github/callback`), then add the credentials and recreate the containers:

```bash
cat >> docker/.env <<EOF
OAUTH_GITHUB_CLIENT_ID=your-client-id
OAUTH_GITHUB_CLIENT_SECRET=your-client-secret
EOF
docker compose -f docker/docker-compose.yml up -d backend
docker compose -f docker/docker-compose.yml up -d --force-recreate frontend
```

Passkeys are bound to the host name in `APP_BASE_URL` and browsers allow them only over HTTPS or on `localhost`. Changing the host name makes existing passkeys unusable.

### Optional: AI assistant

The assistant button is visible in the interface, but it answers only when the assistant is running. Without it, everything else works normally. There are two ways to run it:

| | Option A: API key | Option B: Claude Code |
|---|---|---|
| The model is reached through | the Anthropic API | the Claude Code CLI, signed in with your own account |
| You need | an API key, billed per use | Claude Code with a subscription such as Claude Pro |
| The assistant and MCP server run | in containers | on your machine; the rest stays in containers |
| Intended for | any installation | a developer's own computer, Linux only |

Both need the [ErgoHub MCP server](https://github.com/KonstantinosPapadogiannis/ergohub-mcp), cloned next to this repository in a folder named `ergohub-mcp`. Run this from the repository root:

```bash
git clone https://github.com/KonstantinosPapadogiannis/ergohub-mcp.git ../ergohub-mcp
```

#### Option A: Anthropic API key

```bash
cat >> docker/.env <<EOF
ANTHROPIC_API_KEY=your-key
ASSISTANT_INTERNAL_KEY=$(openssl rand -hex 32)
EOF
docker compose -f docker/docker-compose.yml --profile assistant up -d --build
```

#### Option B: your Claude Code subscription

No API key is involved. The assistant starts `claude` on your computer, so questions count against the usage limits of the account you are signed in with. Do not use this for a server that other people sign in to.

**1. Install the requirements.** On top of those of [Getting started](#getting-started) you need Linux, Docker Compose 2.24 or newer, Python 3.11 or newer with the `venv` module, `curl`, and [Claude Code](https://code.claude.com/docs/en/setup). On Debian or Ubuntu:

```bash
sudo apt install python3-venv curl openssl
```

**2. Sign Claude Code in** with your own account:

```bash
claude auth login
claude auth status      # must report that you are signed in
```

**3. Clone the MCP server** with the command above, if you have not done so already.

**4. Start everything** from the repository root:

```bash
assistant/claude-code/start.sh
```

The script checks the requirements, adds `JWT_SECRET` and `ASSISTANT_INTERNAL_KEY` to `docker/.env` if they are missing, installs the two Python projects into their own virtual environments, starts the containers, and then runs the MCP server and the assistant. The first run takes several minutes. It is ready when it prints `Uvicorn running on unix socket`. Keep that terminal open.

**5. Use it.** Open http://localhost:3000, sign in with an approved account (on a new installation, first [create the administrator](#4-create-the-first-administrator)), press **Ρώτα το ErgoHub** and ask something. A change is only carried out after you confirm its card.

**Stopping.** Press Ctrl+C to stop the assistant and the MCP server. Stop the containers with:

```bash
docker compose -f docker/docker-compose.yml -f assistant/claude-code/compose.yml down
```

Next time, run `assistant/claude-code/start.sh` again. Your data and secrets are kept.

**How it is connected**

```text
browser → nginx (container) → assistant container (socat) → unix socket
        → assistant (your machine) → claude CLI → MCP server 127.0.0.1:8765 → API localhost:8080
```

The CLI's built-in tools are disabled, it sees only ErgoHub tools, and write tools are denied until you confirm. A unix socket is used so that a host firewall does not block the containers.

**If something goes wrong**

| Message or symptom | What to do |
|---|---|
| `Claude Code is not signed in` | Run `claude auth login` |
| `MCP server not found` | Clone it next to this repository, or set `ERGOHUB_MCP_DIR` to its folder |
| `port 8765 is already in use` | Stop the other process, or run with `MCP_PORT=8766` |
| `cannot create a virtual environment` | Install the `venv` module of your Python |
| `Port is already allocated` | Another program uses one of the ports in Getting started. Stop it, or put new ports in a Compose override file and run with `ERGOHUB_COMPOSE_EXTRA=/path/to/override.yml` (also set `ERGOHUB_API_URL` if the API port changes) |
| The assistant does not answer | Check that the script is still running and read its output; the MCP log is in `~/.ergohub-assistant/mcp.log` |

### Optional: knowledge search

With knowledge search the assistant answers questions about rules and features from ErgoHub's own texts. It runs as one more container. Its first build downloads about 2 GB of model weights, and the container may use up to 3 GB of memory.

Turn it on in `docker/.env`:

```bash
cat >> docker/.env <<EOF
KNOWLEDGE_ENABLED=true
KNOWLEDGE_SERVICE_KEY=$(openssl rand -hex 32)
EOF
```

Then start it together with the assistant, which is what asks the questions:

- **Option A:** `docker compose -f docker/docker-compose.yml --profile assistant --profile knowledge up -d --build`
- **Option B:** add the line `COMPOSE_PROFILES=knowledge` to `docker/.env`, then run `assistant/claude-code/start.sh`.

The API sends the texts to the service when it starts. If searches find nothing because the API started before the service was ready, restart it with `docker compose -f docker/docker-compose.yml restart backend`, or rebuild the index as an administrator with `POST /api/admin/knowledge/reindex`. If the application was already running and now shows errors, recreate the web server with `docker compose -f docker/docker-compose.yml up -d --force-recreate frontend`.

The database role of the service takes its password from `KNOWLEDGE_DB_PASSWORD` when the database is first created; see [docker/README.md](docker/README.md) to set it, or to add the role to an older database.

### Optional: voice mode

Voice mode needs an [ElevenLabs](https://elevenlabs.io) account. It is not needed for anything else.

1. **Plan.** It uses the `eleven_v4_turbo` text-to-speech model and the `scribe_v2_realtime` transcription model. Here it ran on the Starter plan (40,000 credits a month); check that your plan includes both models. Measured cost: text to speech about 0.2 credits per character, speech to text about 18 to 24 credits per minute of audio. A short exchange costs a few hundred credits.
2. **Voice.** In the ElevenLabs Voice Library, pick a voice that speaks Greek, add it to *My Voices* and copy its voice ID. Use a voice you are licensed to use.
3. **API key.** Create a restricted key with these permissions only: text to speech, speech to text, Voices (read), Models (read) and User (read), and give it a credit limit.
4. **Env file.** Keep both values outside the repository:

   ```bash
   mkdir -p -m 700 ~/.config/ergohub-voice
   printf 'ELEVENLABS_API_KEY=%s\nELEVENLABS_VOICE_ID=%s\n' 'your-key' 'your-voice-id' > ~/.config/ergohub-voice/env
   chmod 600 ~/.config/ergohub-voice/env
   ```

   Only the backend container reads this file, through `env_file` in [docker/docker-compose.voice.yml](docker/docker-compose.voice.yml). Set `ELEVENLABS_VOICE_ENV` to use another path.
5. **Build and start** with the voice overlay. Name the usernames that get voice. Register those accounts first: public sign-up refuses a name on the list, so that nobody can pick up voice by taking a name that became free. An admin can still create such an account.

   ```bash
   export APP_VOICE_ALLOWED_USERS=your-username
   docker compose -f docker/docker-compose.yml -f docker/docker-compose.voice.yml up -d --build
   ```

   Voice speaks the assistant's answers, so start the assistant with the same overlay, or its next start rebuilds the stack without voice:

   ```bash
   # Option A: API key
   docker compose -f docker/docker-compose.yml -f docker/docker-compose.voice.yml --profile assistant up -d --build
   # Option B: Claude Code subscription
   ERGOHUB_COMPOSE_EXTRA="$PWD/docker/docker-compose.voice.yml" assistant/claude-code/start.sh
   ```

   The overlay sets `APP_VOICE_ENABLED=true` and builds the frontend with `VITE_VOICE_ENABLED=true`. Without it, nothing changes. To try the interface without spending credits or calling ElevenLabs, also set `APP_VOICE_DRY_RUN=true`: the assistant then answers with silence.
6. **Check that it works.** Sign in as an allowed user, open the assistant and press the voice button. Agree to the notice, allow the microphone, say a sentence and press the microphone again to finish. The status line moves through *Σε ακούω*, *Μετατρέπω σε κείμενο* and *Σκέφτομαι*, and then the answer is spoken.
7. **Troubleshooting.**
   - The voice button is missing: the user is not in `APP_VOICE_ALLOWED_USERS`, or the frontend was built without `VITE_VOICE_ENABLED=true`. Rebuild the frontend after changing it.
   - `401` or `403` from the API log: the key is wrong or lacks one of the permissions above.
   - `voice_not_found`: the voice ID is not in *My Voices* of the account that owns the key.
   - Voice stops after a few answers: the daily character limit or the credit reserve was reached. Raise the limits or add credits.
   - The microphone does not open: browsers allow it only on `localhost` or over HTTPS.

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
| Knowledge service tests | `cd knowledge && pip install -e ".[dev]" && pytest` | As above; Docker must be running |
| End-to-end, accessibility and visual tests | `cd frontend && npm run e2e` | See [frontend/README.md](frontend/README.md) for the required setup |

As of 2 December 2026, all 970 backend, 773 frontend, 243 assistant and 270 knowledge service tests pass.

## Configuration

Docker Compose reads variables from `docker/.env`. The defaults are intended for local use only.

| Variable | Required | Purpose |
|---|---|---|
| `JWT_SECRET` | Yes | Signs authentication tokens, at least 32 bytes |
| `POSTGRES_PASSWORD`, `SPRING_DATASOURCE_PASSWORD` | No | Database password; set both to the same value |
| `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD` | No | Object storage administrator |
| `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` | No | Credentials the API uses; must match the two above |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | No | Sender account when a real SMTP server is used |
| `APP_BASE_URL` | No | Public address of the frontend, used in email links, provider redirects and passkeys. Its origin is the only one the API accepts cross-origin requests from |
| `APP_MAIL_FROM` | No | Sender of the emails; Gmail replaces it with the signed-in account unless it is a registered alias |
| `CONTACT_EMAIL` | For deployment | Mailbox users write to, quoted in the revocation email as the appeal address; defaults to the placeholder `contact@ergohub.local` |
| `OAUTH_GOOGLE_CLIENT_ID`, `OAUTH_GOOGLE_CLIENT_SECRET` (likewise `OAUTH_GITHUB_*`, `OAUTH_MICROSOFT_*`) | No | Turns on sign-in with that provider |
| `APP_SESSION_IDLE_TIMEOUT` | No | Inactivity before automatic sign-out, ISO 8601, default `PT30M` |
| `APP_REGISTRATION_MAX_PER_HOUR` | No | Sign-ups accepted from one address in an hour, default 20 |
| `APP_REGISTRATION_MAX_STATUS_POLLS` | No | Sign-up status checks accepted from one address in a minute, default 120. Behind a shared NAT with many open pending-approval tabs, raise it. |
| `APP_LOGIN_MAX_FAILURES` | No | Wrong usernames or passwords accepted from one address in ten minutes, default 20 |
| `APP_LOGIN_ACCOUNT_FREE_FAILURES` | No | Password attempts one account takes, from any address, before waits begin, default 5. The first wait is 30 seconds and doubles for each further attempt |
| `APP_LOGIN_ACCOUNT_MAX_DELAY` | No | Longest wait on one account, ISO 8601, default `PT15M` |
| `ANTHROPIC_API_KEY` | Assistant only | Access to the language model |
| `ASSISTANT_INTERNAL_KEY` | Assistant only | Shared key between the assistant and the API |
| `KNOWLEDGE_ENABLED` | Knowledge search only | `true` makes the API index the platform texts and offer search; default `false` |
| `KNOWLEDGE_SERVICE_KEY` | Knowledge search only | Shared key between the API and the knowledge service; while it is empty, the service rejects every indexing and search request |
| `APP_VOICE_ENABLED` | Voice mode only | `true` turns on the `/api/voice` endpoints; default `false` |
| `APP_VOICE_ALLOWED_USERS` | Voice mode only | Comma-separated usernames that get voice; empty means nobody |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Voice mode only | Restricted key and voice ID, read from the env file; never sent to the browser |
| `APP_VOICE_DRY_RUN` | No | `true` returns silence and does not call ElevenLabs; default `false` |
| `APP_VOICE_DAILY_CHARS_PER_USER`, `APP_VOICE_DAILY_CHARS_TOTAL` | No | Characters spoken per user and in total per day, reset at midnight in Athens; defaults 2,000 and 6,000 |
| `APP_VOICE_DAILY_STT_TOKENS_PER_USER` | No | Speech-to-text tokens (spoken turns) per user per day, reset at midnight in Athens; default 100 |
| `APP_VOICE_TTS_CREDIT_MULTIPLIER` | No | Credits counted per spoken character against the balance, default 1.0 |
| `VITE_VOICE_ENABLED` | Voice mode only | Build argument of the frontend image; `true` includes the voice layer, default `false` |
| `KNOWLEDGE_DB_PASSWORD` | No | Password of the knowledge service's database role, applied when the role is created; default `change-me` |

The API accepts cross-origin browser requests only from the origin (scheme, host and port) of `APP_BASE_URL`, by default `http://localhost:3000`. If you serve the application from another address, set the variable to that address and recreate the backend container.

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

- Passwords are stored as BCrypt hashes. Signed tokens are backed by session records on the server, which end on sign-out, after inactivity, after 24 hours at most and on a password reset.
- An external account is never linked because the e-mail address matches, and administrators cannot sign in with one.
- Changing sign-in methods requires a recent sign-in, and the last method cannot be removed.
- Sign-in with a password, a provider or a passkey, sign-up and password reset requests are rate limited per client address.
- Password guesses against one account are slowed down however many addresses they come from: after five attempts the account waits 30 seconds, then 1, 2, 4 minutes and so on up to 15, and the sign-in page says how long. An account is never locked for good, so nobody can lock another person out, and the waits apply only to the password: a passkey, a provider or a password reset still works, and finishing a reset ends the wait. Counters are in memory and belong to one replica.
- Accounts and projects require administrator approval.
- Chat, applications, CVs and project actions are checked against ownership, not only role.
- The assistant acts with the signed-in user's token, changes need a confirmation card, and a conversation can be opened only by its owner.
- Voice mode keeps the ElevenLabs key on the server, hands the browser only a single-use token for speech to text, never sends the voice ID to the frontend, stores no audio and cannot confirm an action: confirmation is possible only with the button on the card.
- Search over the platform texts returns only what the caller's role may read. The knowledge service publishes no port and needs a shared key.
- The WebSocket connection authenticates with its first message and rejects unknown origins.
- Secrets are supplied through the environment. [kubernetes/secret.example.yml](kubernetes/secret.example.yml) shows the expected shape for Kubernetes.

The default Compose configuration is a development setup: it uses placeholder passwords, exposes service ports and captures e-mail with MailHog. Do not expose it to the internet as it is.

## Repository layout

```text
src/            Spring Boot API (Java 21)
frontend/       React application, unit tests and Playwright suites
assistant/      FastAPI assistant service
knowledge/      Knowledge service: indexing and search over the platform texts
docker/         Dockerfiles and Docker Compose
kubernetes/     Kubernetes manifests
ansible/        Ansible playbooks
jenkins/        Jenkins pipelines
azure/          Azure deployment script
design/         Design references for the redesign
docs/           Manual, architecture, user guide, policies, help pages, screenshots and working notes
```

## Authors

ErgoHub began in 2025 as coursework for the course "Basic Concepts and Tools of DevOps" (DIT250) at the Department of Informatics and Telematics, Harokopio University of Athens, done by Team 49. That original coursework is a joint work with Anastasiia Zervas and is credited as such in the [LICENSE](LICENSE).

Everything built after the coursework is the sole work of [Konstantinos Papadogiannis](https://github.com/KonstantinosPapadogiannis): the redesign, the REST API work, the MCP server ([ergohub-mcp](https://github.com/KonstantinosPapadogiannis/ergohub-mcp)) and the RAG assistant.

## Licence

Copyright (c) 2025-2026 Konstantinos Papadogiannis and Anastasiia Zervas. All rights reserved.

**This is not open-source software.** The repository is public so that employers and clients can assess the work. You may read the code and run an unmodified copy privately, with test data, for that purpose. Copying, modifying, redistributing, deploying or reusing any part of it, including in coursework or a portfolio, and using it to train AI models, requires the written permission of the copyright holders. The full terms and contact details are in [LICENSE](LICENSE).

