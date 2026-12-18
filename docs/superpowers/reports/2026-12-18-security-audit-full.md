# ErgoHub: full security audit (2026-12-18)

Scope: the whole application, not only the commits after ad813bb. Start HEAD 3e84a33, branch `redesign`. Nothing was pushed.
Method: static review of the code, scanners (OSV over `mvn dependency:list`, `npm audit`, `pip-audit`, gitleaks), the Testcontainers suites, and for each finding a failing test first, then the fix, one commit per finding.

**Not done:** dynamic tests on :3020. The stack was down at the start and starting it needs the owner's approval. Everything below was verified with unit/integration tests, throwaway containers and a headless browser, never on :3010 or :3020. No data was touched, so no dump or restore was needed.

## Findings

| # | Severity | Where | What | Reproduction | Fix | Status |
|---|----------|-------|------|--------------|-----|--------|
| 1 | Medium | `docker/nginx.conf`, `frontend/nginx-k8s.conf` | The single page app was served without CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy (add_header in the server block is dropped inside `location /` once that block adds its own). The JWT lives in localStorage, so CSP is the main XSS mitigation. | `NginxSecurityHeadersTest` red 3/3 | Headers in `location /`, HSTS only in the k8s config. Chromium loaded `/`, `/login`, `/register` with 0 CSP violations | Fixed `3966e53` |
| 2 | High/Critical | `frontend/package-lock.json` | 13 advisories (2 critical, 6 high): axios, react-router, form-data, follow-redirects, terser... | `npm audit` 13 vulns | `npm audit fix`; build, 1445 vitest tests pass, `npm audit` 0 | Fixed `390edfd` |
| 3 | High/Critical | `pom.xml` | 100+ advisories (Tomcat 34, Spring, Jackson, PostgreSQL driver, log4j2, bcprov, snappy, guava, commons-lang3, minio/okhttp) | OSV scan of `mvn dependency:list` | Spring Boot 3.4.1 to 3.5.16 plus pinned versions; full suite 1748 green | Fixed `f4c5859`, see open item A |
| 4 | Low/Medium | `ChatController.send` | No limit on messages per account (spam, storage fill through attachments) | `ChatSendLimitIT` got 200 instead of 429 | `chatSendLimiter`, 30 per minute per user (`APP_CHAT_MAX_SENDS_PER_MINUTE`) | Fixed `41de784` |
| 5 | Low | `ApplicationController.requireAcceptableCv` | A CV was checked by extension and size only, content never | `CvCompleteReportIT.applyRejectsCvWhoseContentIsNotItsFileType` got 201 instead of 400 | Same content check as chat attachments | Fixed `7b3c61a` |
| 6 | Low/Medium | `docker/Dockerfile.backend` | Backend container ran as root | `BackendImageUserTest` red; image now `uid=10001(ergohub)` | `USER ergohub` | Fixed `90494d9`, needs image rebuild |
| 7 | Medium | `docker/docker-compose.yml` | Postgres 5433, backend 8080, MinIO 9002/9003, MailHog 8032/8031, Jenkins 8081/50000 published on all interfaces with `change-me`/`minioadmin` fallbacks | `ComposePortsTest` red | Bound to `127.0.0.1:` (only the web page 3000 stays public) | Fixed `7263259` |

## Open items (owner decisions or outside the repo)

- **A. Spring 7.** After the bumps OSV still reports spring-web and spring-webmvc 6.2.19 (one is marked critical: GHSA-j9f9-w8pj-32f8 and pc63). Both are fixed only in Spring Framework 7, which means a Spring Boot 4 migration. Needs a decision and a plan.
- **B. Login throttle is per IP only.** A password spray from many IPs against one account is not slowed. A hard per-account lockout would let anyone lock out a victim, so I did not add one. Recommendation: per-account soft limit with progressive delay.
- **C. `../ergohub-seed-stack/nginx.conf` (used by :3020) has no add_header at all.** It lives outside the repo; apply the same headers as `docker/nginx.conf`. `kubernetes/nginx-k8s.conf` was not touched.
- **D. Rate limits missing on other writes:** project posting, reports, applications, uploads (Low).
- **E. `spring.jpa.show-sql=true`** in `application.properties:24` writes every SQL statement to the logs (Low). Should be false outside dev.
- **F. `EmailService.java:48` logs `e.getMessage()`,** which for mail errors can contain the recipient address (Low). The other mail log lines already log the class name only.
- **G. Jenkins profile** runs privileged with docker.sock mounted, and `docker/entrypoint.sh` does `chmod 666` on it. CI only, but anyone on that host gets root. Now loopback only.
- **H. Sign-up reveals EMAIL_TAKEN/USERNAME_TAKEN.** Accepted earlier by the owner; limited to 20 registrations an hour per IP.
- **I. Info:** `FreelancerProfileRepository.search` does not escape `%` and `_` in LIKE; prompt injection through user data into the assistant remains a residual risk (every write needs the confirmation card with the exact parameters); the old hardcoded JWT secret in history (`JwtService.java:18`, commit df8162da) was rotated.
- **J. Not reviewed:** `setup-jenkins-credentials.sh`, `kubernetes/secret.example.yml`, `assistant/.env.example`, ansible files, Flyway V1-V34 read only through grep (no default users or secrets inserted; password tokens stored hashed), `AccountSecurityService` and `PasskeyService` line by line (covered by their ITs).

## Reviewed and found sound

JWT (signature, algorithm, token version, session id, enabled flag), idle timeout, logout, password reset (hashed token, 30 minutes, single use, limits), OAuth (state, PKCE, nonce, cookies, redirect from config, no auto-linking), WebSocket (first-frame auth, Origin check, per-frame budget), chat permissions, admin-only `/api/mail`, `/api/user`, `/api/admin`, notification ownership, review participation (`@access.isChatParticipant`), IDOR matrix (`PermissionMatrixIT` 101/101), all JPQL parametrized, no actuator, no `dangerouslySetInnerHTML`, DOCX preview blocks dangerous properties, open redirect (`returnPath.ts` accepts only four prefixes), generic 500 body without stack, plain-text emails with links from the configured base URL, voice proxy (key only in a header, base URL from config so no SSRF, no redirects, allowlist, daily budget), assistant key guard (constant-time) and write tools only through the user's confirmation, knowledge service key (`hmac.compare_digest`), assistant/knowledge/mcp images already non-root, multipart 6/7 MB.

## Scanners

- OSV (Maven): see finding 3 and item A. `npm audit`: 0 after fix. `pip-audit`: assistant, knowledge, ergohub-mcp, no known vulnerabilities.
- gitleaks over the Freelance history: 5 hits, all test tokens or old rotated values. ergohub-mcp history: 0. Working tree hits are git-excluded logs (`.superpowers/sdd`), the gitignored `assistant/.env` and tests.

## What needs a rebuild or deploy on :3020

1. Backend image (Spring Boot 3.5.16, chat limiter, CV check, non-root user).
2. Frontend image (new lockfile) and the nginx config of the seed stack (item C).
3. Compose ports only matter for the compose in this repo; the seed stack has its own file.
4. After the restart, check by hand in a browser: voice (microphone and the ElevenLabs socket under the new CSP), the PDF viewer (blob iframe) and the DOCX preview. The headless run covered only `/`, `/login`, `/register`.
