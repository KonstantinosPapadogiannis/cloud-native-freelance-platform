# ErgoHub: full security audit (2026-12-18)

Scope: the whole application, not only the commits after ad813bb. Start HEAD 3e84a33 (second session: 491d72b), branch `redesign`. Nothing was pushed.
Method: static review of the code, scanners (OSV over `mvn dependency:list`, `npm audit`, `pip-audit`, gitleaks), the Testcontainers suites, and for each finding a failing test first, then the fix, one commit per finding.

**Second session (2026-12-18, afternoon Athens):** the seed stack :3020 was started with the owner's approval, rebuilt as `sec-491d72b` (backend and frontend) with the new nginx headers, and checked. The dynamic tests ran on a throwaway stack (`ergohub-sec`, own database, ports 3030/8099, torn down with its volumes afterwards) so that no real account on :3020 was touched. Users, projects and chat_messages on :3020 are 33, 61, 33 before and after (dump in `ergohub-backups/seed-copy-before-security-rebuild-20261218-1149`).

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
| 8 | Medium | `docker/nginx.conf` (and the seed copy) | Every proxy block sent `X-Forwarded-For $proxy_add_x_forwarded_for`, which appends to what the client sent. Tomcat trusts the header from a private peer, so a client chose the address the login limiter saw: a new fake address per request gave 401 every time with no 429 | `NginxForwardedForTest` red; dynamic: 20 spoofed failures, no 429 | `$remote_addr` in all 11 places. Through nginx the same spoofed requests now give 429 | Fixed `c549e27` |
| 9 | Medium | `ansible/deploy-k8s-full.yml`, `deploy-k8s-simple.yml` | Database and MinIO passwords written in the playbooks, in git since the first import and the repository is public | `AnsiblePlaybooksSecretsTest` red | `secretKeyRef` on `freelance-secrets`; `MINIO_ACCESS_KEY` added to `secret.example.yml`. **The old values are still in history: rotate them if they were ever used on a real cluster** | Fixed `c778d81` |
| 10 | Low | `setup-jenkins-credentials.sh` | The generated file with the Azure service principal secret was world-readable and not ignored by git | `JenkinsCredentialsScriptTest` red | `umask 077`, `azure-credentials-*.txt` in `.gitignore` | Fixed `9495e01` |

## Open items (owner decisions or outside the repo)

- **A. Spring 7.** After the bumps OSV still reports spring-web and spring-webmvc 6.2.19 (one is marked critical: GHSA-j9f9-w8pj-32f8 and pc63). Both are fixed only in Spring Framework 7, which means a Spring Boot 4 migration. Needs a decision. Plan: `docs/superpowers/plans/2026-12-18-security-followups.md`, part A.
- **B. Login throttle is per IP only.** A password spray from many IPs against one account is not slowed. A hard per-account lockout would let anyone lock out a victim, so I did not add one. Recommendation: per-account soft limit with progressive delay. Plan: `docs/superpowers/plans/2026-12-18-security-followups.md`, part B.
- **C. Done on :3020.** `../ergohub-seed-stack/nginx.conf` now has the five headers and `$remote_addr`, reloaded. It lives outside the repo; the previous file is in the backup directory.
- **D. Rate limits missing on other writes:** project posting, reports, applications, uploads (Low).
- **E. `spring.jpa.show-sql=true`** in `application.properties:24` writes every SQL statement to the logs (Low). Should be false outside dev.
- **F. `EmailService.java:48` logs `e.getMessage()`,** which for mail errors can contain the recipient address (Low). The other mail log lines already log the class name only.
- **G. Jenkins profile** runs privileged with docker.sock mounted, and `docker/entrypoint.sh` does `chmod 666` on it. CI only, but anyone on that host gets root. Now loopback only.
- **H. Sign-up reveals EMAIL_TAKEN/USERNAME_TAKEN.** Accepted earlier by the owner; limited to 20 registrations an hour per IP.
- **I. Info:** `FreelancerProfileRepository.search` does not escape `%` and `_` in LIKE; prompt injection through user data into the assistant remains a residual risk (every write needs the confirmation card with the exact parameters); the old hardcoded JWT secret in history (`JwtService.java:18`, commit df8162da) was rotated.
- **J. Reviewed in the second session:** `setup-jenkins-credentials.sh` (finding 10), `kubernetes/secret.example.yml` and `assistant/.env.example` (placeholders only), ansible files (finding 9; plus `setup-vm.yml` does `curl | sh` of get.docker.com and downloads docker-compose `latest` without a checksum, Low, report only; `inventory.yml` keeps `minio_access_key: "minioadmin"` as a default), Flyway V1-V34 (no users, secrets or grants except the optional `knowledge_service` role; V27 is a Java migration), `AccountSecurityService` and `PasskeyService` line by line (recent sign-in required for every change, users locked before counting methods, challenge bound to user, session and token version, name limited to 60 characters, no finding).
- **K. Direct access to the backend port still trusts `X-Forwarded-For`.** Only matters for someone who reaches 127.0.0.1:8080/8098 on the host, since the compose now publishes it on loopback only (Low, residual).
- **L. Old ansible credentials remain in the public history** (finding 9). Rotating is the owner's decision; rewriting history is not proposed.

## Reviewed and found sound

JWT (signature, algorithm, token version, session id, enabled flag), idle timeout, logout, password reset (hashed token, 30 minutes, single use, limits), OAuth (state, PKCE, nonce, cookies, redirect from config, no auto-linking), WebSocket (first-frame auth, Origin check, per-frame budget), chat permissions, admin-only `/api/mail`, `/api/user`, `/api/admin`, notification ownership, review participation (`@access.isChatParticipant`), IDOR matrix (`PermissionMatrixIT` 101/101), all JPQL parametrized, no actuator, no `dangerouslySetInnerHTML`, DOCX preview blocks dangerous properties, open redirect (`returnPath.ts` accepts only four prefixes), generic 500 body without stack, plain-text emails with links from the configured base URL, voice proxy (key only in a header, base URL from config so no SSRF, no redirects, allowlist, daily budget), assistant key guard (constant-time) and write tools only through the user's confirmation, knowledge service key (`hmac.compare_digest`), assistant/knowledge/mcp images already non-root, multipart 6/7 MB.

Dynamic, second session (throwaway stack through nginx): about 40 IDOR checks across two clients, two freelancers and an admin, all refused with 403 or 401 as expected (cross-user project, application, CV, chat, review, notification, admin-only endpoints, role escalation by `PUT /api/user`); mass assignment of `isVerified` on register ignored; tampered, `alg: none` and garbage tokens 401, a token after logout 401; upload names with traversal sequences stored only as display names (keys are server-generated), CRLF name 400, fake PDF/DOCX and PHP payload 400, 8 MB 413; CORS refuses evil origins, `null` and suffix lookalikes; WebSocket refuses a foreign Origin, a bad token and frames before auth.

## Scanners

- OSV (Maven): see finding 3 and item A. `npm audit`: 0 after fix. `pip-audit`: assistant, knowledge, ergohub-mcp, no known vulnerabilities.
- gitleaks over the Freelance history: 5 hits, all test tokens or old rotated values. ergohub-mcp history: 0. Working tree hits are git-excluded logs (`.superpowers/sdd`), the gitignored `assistant/.env` and tests.

## Browser checks under the new CSP (second session)

- Headless Chromium (full, with the PDF viewer) on the throwaway stack: the PDF preview (blob iframe) and the DOCX preview open with 0 `securitypolicyviolation` events and 0 console errors. A valid PDF renders in the viewer; the 387-byte hand-written probe PDF shows the viewer's own error with and without CSP, so that is the file, not the policy.
- Voice on :3020 as `admin`, fake microphone: the consent card, the microphone and the Scribe socket `wss://api.elevenlabs.io/v1/speech-to-text/realtime` open with 0 violations and 0 failed requests. No message was sent. A real microphone and the spoken answers (TTS) are not covered by the headless run: please try them once by hand.

## What was deployed on :3020

Backend and frontend `sec-491d72b`, new `nginx.conf`. The images are built from 491d72b, so they do not contain findings 8-10; those change only the nginx config (applied by hand), test and deploy files. The next image rebuild will include them. Rollback: `override.yml.bak-voice-3e84a33`, `nginx.conf.before` and the dump in the backup directory.
