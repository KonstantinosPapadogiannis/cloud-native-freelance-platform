# Phase 2b: Notifications and Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the 15 remaining live-audit FAILs of notifications and chat (N-01, N-02, N-03, N-04, N-06, N-09, NT-01, NT-03, C-02..C-08) into OK, without breaking the 458 backend and 310 frontend tests.

**Architecture:** Notifications become `type + params` (JSON text column); the backend never stores display text and the frontend builds Greek text from a template map. Notification creation moves into the services that perform the state change, so it commits or rolls back with it. Chat access is decided by `@access.isChatParticipant(#projectId)` (same pattern as `AccessService` from 2a); service-level state rules throw `ApiException` with an `ErrorCode`.

**Tech Stack:** Spring Boot 3 / JPA / Flyway (JDK 21, `./mvnw`), JUnit + MockMvc (`ApiTestBase`), React + vitest, `scripts/audit/live_audit.py`.

**Spec:** `docs/audit/2026-11-audit.md` section 8 (the 15 FAILs), section 2 rows N-xx / NT-xx / C-xx, section 3 (C-04, C-05 evidence).

## Global Constraints

- Branch `redesign` only. Run `git branch --show-current` before every commit; stop if it prints `main`.
- Commits: English, Conventional Commits, imperative, subject ≤ 72 chars, body says what and why. No AI attribution. No push without owner approval.
- No `System.out/err` left in `NotificationController`, `NotificationService`, `EmailService`: use SLF4J.
- Errors use `ApiException(HttpStatus, ErrorCode, detail)` and the existing `GlobalExceptionHandler` body format.
- Timestamps in API responses: ISO-8601 with offset (`ISO_OFFSET_DATE_TIME`, UTC prints as `Z`).
- UI text natural Greek; code, comments, commits English. Never fabricate data in the UI.
- Tests: run the touched class after each task; the full suite (`./mvnw test`, `npx vitest run`) only in Task 8.
- Migrations: next free version is `V5` (V1..V4 exist). Tests run with Flyway disabled, so Task 1 also verifies the migration against the real stack (lesson from the V3 clash).

## Review Focus

- Blank or oversized chat message (> 2000 chars): expect 400 `VALIDATION_FAILED`, not a stored row. Test in Task 5.
- `?size=0`, `?size=-1`, `?size=100000`, `?page=-1` on chat history: expect 400 or a clamped size, never 500 or the whole table. Test in Task 5.
- Mark-as-read of a non-existent notification id: expect 404 `NOT_FOUND`, not a silent 200. Test in Task 2.
- Notification fan-out when there is no admin in the database: the user action (register, create project, report) must still succeed. Test in Task 3.
- Old rows written before V5 (`params` NULL, English `message`): list endpoint must still return 200 and the UI must show a neutral Greek fallback. Test in Tasks 1 and 7.

---

### Task 1: Notification model as type + params (NT-03, backend half)

**Files:**
- Create: `src/main/resources/db/migration/V5__notification_params.sql`
- Create: `src/main/java/dit/hua/gr/backend/util/IsoTime.java`
- Modify: `model/Notification.java`, `model/NotificationType.java`, `dto/NotificationDTO.java`, `service/NotificationService.java`, `repository/UserRepository.java` (only if `findByRole(Role)` is not enough)
- Modify call sites of `createNotification`: `ApplicationController` (3), `ProjectController` (1), `ReportController` (1), `ChatController` (1)
- Test: `src/test/java/dit/hua/gr/backend/service/NotificationServiceTest.java` (update), new `src/test/java/dit/hua/gr/backend/api/NotificationApiIT.java`

**Interfaces:**
- Produces: `NotificationType` gains `USER_REGISTERED, ACCOUNT_APPROVED, ACCOUNT_REVOKED, PROJECT_SUBMITTED, PROJECT_APPROVED, PROJECT_DENIED, REPORT_SUBMITTED`.
- Produces: `Notification.params: String` (JSON object text, nullable); `message` column becomes nullable and is no longer written.
- Produces: `NotificationService.notify(User user, NotificationType type, Map<String,String> params): Notification` and `notifyAdmins(NotificationType type, Map<String,String> params): void` (one row per ADMIN user, no-op when none).
- Produces: `NotificationDTO(Long id, NotificationType type, Map<String,String> params, String timestamp, boolean read)`; no `message` field.
- Produces: `IsoTime.format(LocalDateTime): String` (system zone to `OffsetDateTime`, `ISO_OFFSET_DATE_TIME`).
- Param keys, one per type: `projectId`, `projectTitle`, `username`, `reason` (only where a reason exists). Document the table in the `NotificationType` Javadoc; the frontend template map in Task 7 mirrors it.

- [x] **Step 1: Write failing tests.** In `NotificationServiceTest`: `notifyStoresTypeAndParamsAsJson`, `notifyAdminsCreatesOneRowPerAdmin` (two admins, assert two saves), `notifyAdminsWithoutAdminsIsNoop`. In `NotificationApiIT`: `listReturnsTypeAndParamsWithoutMessage` (GET `/api/notifications` has `type`, `params.projectTitle`, no `message` key, `timestamp` matches `.*(Z|[+-]\d\d:\d\d)$`), `legacyRowWithNullParamsIsListed` (row saved with `params = null` returns 200 and `params == {}`).
- [x] **Step 2: Run** `./mvnw test -Dtest=NotificationServiceTest,NotificationApiIT`. Expected: FAIL (methods and fields missing).
- [x] **Step 3: Implement** the migration (`ALTER TABLE notifications ADD COLUMN params TEXT NULL; ALTER TABLE notifications MODIFY message VARCHAR(255) NULL;`, check the real column type in V1 first), the entity/DTO/service changes with the signatures above, and delete the old `createNotification(User,String,NotificationType)`. Serialize params with the injected Spring `ObjectMapper`. Replace every try/catch + `System.err` in the service with plain code (the global handler already formats errors). Switch the six existing call sites to `notify(...)` with params.
- [x] **Step 4: Run** the same command. Expected: PASS. Then `./mvnw test -Dtest='Application*,Project*,CvCompleteReportIT,ChatServiceTest'` to catch call-site breakage. Expected: PASS.
- [x] **Step 5: Verify the migration on the real stack:** `docker compose up -d --build backend`, then `docker compose logs backend | grep -i "flyway\|Started"`. Expected: "Successfully applied 1 migration ... V5" and the app starts.
- [x] **Step 6: Commit** `feat(notifications): store type and params instead of English text`.

### Task 2: Notification ownership and controller cleanup (NT-01)

**Files:**
- Modify: `controller/NotificationController.java`, `service/NotificationService.java`
- Test: `NotificationApiIT`

**Interfaces:**
- Consumes: Task 1 `NotificationService`.
- Produces: `NotificationService.markAsRead(Long id, User actor): void`; throws `ApiException(NOT_FOUND, NOT_FOUND)` for unknown id and `ApiException(FORBIDDEN, FORBIDDEN)` when `notification.user.id != actor.id`.

- [x] **Step 1: Write failing tests** in `NotificationApiIT`: `otherUserCannotMarkNotificationAsRead` (403, row still unread), `ownerMarksNotificationAsRead` (200, row read), `markUnknownNotificationReturns404`, `unreadCountPropagatesServerErrors`-style test is NOT needed: instead `unreadCountReturnsNumberForEachRole` for CLIENT, FREELANCER, ADMIN.
- [x] **Step 2: Run** `./mvnw test -Dtest=NotificationApiIT`. Expected: FAIL on the 403 and 404 tests.
- [x] **Step 3: Implement** the new `markAsRead` signature; in the controller remove all try/catch and `System.err` blocks (errors now reach the global handler, so the 500 swallowing in `markAsRead` and the `0L` swallowing in `getUnreadCount` go away), resolve the actor with the same helper the other controllers use for `currentUser(authentication)`.
- [x] **Step 4: Run** `./mvnw test -Dtest=NotificationApiIT,PermissionMatrixIT`. Expected: PASS (the matrix must stay green).
- [x] **Step 5: Commit** `fix(notifications): only the owner can mark a notification as read`.

### Task 3: Lifecycle notifications created inside the services (N-01, N-02, N-03, N-04, N-06, N-09)

**Files:**
- Modify: `service/AuthenticationService.java` (`register`), `service/UserService.java` (`setVerified`), `service/ProjectService.java` (`create`, `approve`, `deny`), `service/ApplicationService.java` (`accept` loop), `service/ReportService.java` (`create`)
- Modify: the controllers touched in Task 1 only to remove duplicate notifications if a service now owns that event
- Test: `AuthIT` or `AdminUserIT`, `ProjectApiIT`, `ApplicationApiIT`, `CvCompleteReportIT` (one new test each, below)

**Interfaces:**
- Consumes: `NotificationService.notify`, `notifyAdmins` (Task 1). Services take `NotificationService` by constructor injection.
- Event table (type, recipient, params): register → `USER_REGISTERED`, admins, `{username, role}`; `setVerified(true)` → `ACCOUNT_APPROVED`, the user, `{reason}`; `setVerified(false)` → `ACCOUNT_REVOKED`, the user, `{reason}`; `ProjectService.create` → `PROJECT_SUBMITTED`, admins, `{projectId, projectTitle, username}`; `approve` / `deny` → `PROJECT_APPROVED` / `PROJECT_DENIED`, the project's client, `{projectId, projectTitle, reason}`; auto-rejected applicants in `accept` → `APPLICATION_REJECTED`, each rejected freelancer, `{projectId, projectTitle}`; `ReportService.create` → `REPORT_SUBMITTED`, admins, `{projectId, projectTitle, username}`.

- [x] **Step 1: Write failing tests** (MockMvc, assert via `GET /api/notifications` and `/unread-count` as the recipient): `registeringAFreelancerNotifiesAdmins` (N-01), `verifyingAUserNotifiesThatUser` (N-02, also `revokingNotifiesWithAccountRevoked`), `creatingAProjectNotifiesAdmins` (N-03), `approvingAndDenyingNotifyTheClient` (N-04, assert both types and the `reason` param), `acceptingOneApplicationNotifiesTheAutoRejectedApplicant` (N-06, assert exactly one `APPLICATION_REJECTED` for the loser and none for the winner), `reportingNotifiesAdmins` (N-09), `actionsSucceedWhenNoAdminExists` (delete admins in the fixture, register still returns 201).
- [x] **Step 2: Run** `./mvnw test -Dtest=AuthIT,AdminUserIT,ProjectApiIT,ApplicationApiIT,CvCompleteReportIT`. Expected: the 7 new tests FAIL, the old ones PASS.
- [x] **Step 3: Implement** the event table. Each call sits inside the existing `@Transactional` method after the state change, so a rollback removes the notification. If a service is not transactional yet, add `@Transactional` to the method.
- [x] **Step 4: Run** the same command plus `PermissionMatrixIT`. Expected: PASS.
- [x] **Step 5: Commit** `feat(notifications): notify admins, clients and applicants on lifecycle events`.

### Task 4: Chat access control and error codes (C-02, C-03, C-04, C-05)

**Files:**
- Modify: `security/AccessService.java`, `controller/ChatController.java`, `service/ChatService.java`, `exception/ErrorCode.java`
- Test: new `src/test/java/dit/hua/gr/backend/api/ChatApiIT.java`; update `ChatServiceTest` and `AccessServiceIT`

**Interfaces:**
- Produces: `AccessService.isChatParticipant(Long projectId): boolean` (caller is the project's client or its assigned freelancer; false for anonymous, unknown id, ADMIN).
- Produces: `ErrorCode.CHAT_UNAVAILABLE`.
- Produces: `ChatService.saveMessage(Integer projectId, User sender, String content)` throws `ApiException(CONFLICT, CHAT_UNAVAILABLE, ...)` unless the project is `IN_PROGRESS` with a freelancer assigned. `getMessages` for a project with no freelancer returns an empty list.
- Both endpoints get `@PreAuthorize("@access.isChatParticipant(#projectId)")` in place of the role check; the in-service `RuntimeException` checks and the null-unsafe `project.getFreelancer().equals` are removed.

- [x] **Step 1: Write failing tests** in `ChatApiIT`: `unrelatedClientCannotReadChat` (403), `rejectedFreelancerCannotReadChat` (403), `unrelatedClientCannotSend` (403), `participantsCanReadAndSend` (200 both ways), `sendOnProjectWithoutFreelancerReturns409WithBody` (409, body `code == "CHAT_UNAVAILABLE"`), `sendOnCompletedProjectReturns409`, `readOnUnknownProjectReturns403`. In `AccessServiceIT`: `isChatParticipant` for client, assigned freelancer, other freelancer, admin, anonymous.
- [x] **Step 2: Run** `./mvnw test -Dtest=ChatApiIT,AccessServiceIT,ChatServiceTest`. Expected: FAIL.
- [x] **Step 3: Implement** per Interfaces. Resolve the sender with the shared `currentUser(authentication)` helper so the service receives a `User`.
- [x] **Step 4: Run** the same command plus `PermissionMatrixIT`. Expected: PASS.
- [x] **Step 5: Commit** `fix(chat): restrict project messages to the client and assigned freelancer`.

### Task 5: Chat timestamp format, pagination and message validation (C-06, C-07)

**Files:**
- Modify: `dto/MessageDTO.java` (timestamp stays `String`, now from `IsoTime.format`), `dto/MessageRequest.java`, `repository/ChatMessageRepository.java`, `service/ChatService.java`, `controller/ChatController.java`
- Test: `ChatApiIT`, `ChatServiceTest`

**Interfaces:**
- Consumes: `IsoTime.format(LocalDateTime)` (Task 1).
- Produces: `ChatMessageRepository.findByProject(Project, Pageable): Page<ChatMessage>`.
- Produces: `GET /api/chat/{projectId}/messages?page=0&size=50` returns the newest `size` messages of page `page` in ascending time order as a plain JSON array; header `X-Total-Count` carries the total. Default `size` 50, max 100. `page < 0` or `size < 1` → 400 `VALIDATION_FAILED`; `size > 100` is clamped to 100.
- Produces: `MessageRequest.content` validated `@NotBlank @Size(max = 2000)` and `@Valid` on the controller parameter.

- [x] **Step 1: Write failing tests** in `ChatApiIT`: `timestampIsIsoWithOffset` (regex `^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:\d\d)$`), `sizeOneReturnsOnlyTheNewestMessage` (two sent, `?size=1` returns 1, content equals the second), `secondPageReturnsTheOlderMessage`, `totalCountHeaderIsSet`, `invalidPagingReturns400` (`size=0`, `size=-1`, `page=-1`), `hugeSizeIsClamped` (`size=100000` returns 200 and the call asks the repository for 100), `blankMessageReturns400`, `messageOver2000CharsReturns400`.
- [x] **Step 2: Run** `./mvnw test -Dtest=ChatApiIT,ChatServiceTest`. Expected: FAIL on the new tests.
- [x] **Step 3: Implement** per Interfaces; query with `PageRequest.of(page, size, Sort.by(DESC, "timestamp"))` then reverse the page content before mapping.
- [x] **Step 4: Run** the same command. Expected: PASS.
- [x] **Step 5: Commit** `feat(chat): paginate history and return ISO-8601 timestamps`.

### Task 6: Conversation list (C-08)

**Files:**
- Create: `dto/ConversationDTO.java`, `controller/ConversationController.java`
- Modify: `repository/ProjectRepository.java`, `repository/ChatMessageRepository.java`, `service/ChatService.java`
- Test: `ChatApiIT`, `PermissionMatrixIT` (add the row)

**Interfaces:**
- Produces: `GET /api/conversations`, roles CLIENT and FREELANCER, returns `List<ConversationDTO>` ordered by `lastMessageAt` desc (projects without messages last, by title).
- Produces: `ConversationDTO(Integer projectId, String projectTitle, String counterpartUsername, String lastMessage, String lastMessageAt)`; `lastMessage` and `lastMessageAt` are null when the project has no messages; `lastMessageAt` uses `IsoTime.format`.
- Produces: `ProjectRepository.findChatProjectsFor(User user): List<Project>` (projects in `IN_PROGRESS` or `COMPLETED` where the user is client or assigned freelancer); `ChatMessageRepository.findFirstByProjectOrderByTimestampDesc(Project): Optional<ChatMessage>`; `ChatService.conversationsFor(User): List<ConversationDTO>`.

- [x] **Step 1: Write failing tests:** `clientSeesOnlyOwnConversations` (two projects of two clients, each sees one), `freelancerSeesAssignedProject`, `conversationShowsLastMessage`, `projectWithoutMessagesStillListedWithNulls`, `adminGets403` and `anonymousGets401` (also as rows in `PermissionMatrixIT`).
- [x] **Step 2: Run** `./mvnw test -Dtest=ChatApiIT,PermissionMatrixIT`. Expected: FAIL (404 or missing rows).
- [x] **Step 3: Implement** per Interfaces. One query per conversation for the last message is accepted for now (a user has few active projects); note it in a code comment, no premature optimization.
- [x] **Step 4: Run** the same command. Expected: PASS.
- [x] **Step 5: Commit** `feat(chat): add the conversation list endpoint`.

### Task 7: Frontend Greek notification text and chat contract

**Files:**
- Create: `frontend/src/utils/notificationText.js`, `frontend/src/utils/__tests__/notificationText.test.js`
- Modify: `frontend/src/components/NotificationPanel.jsx`, `frontend/src/services/ChatServices.jsx`, `frontend/src/services/NotificationServices.jsx`, `frontend/src/components/Chat.jsx`
- Test: `frontend/src/services/__tests__/ChatServices.test.js`, `frontend/src/components/__tests__/NotificationIcon.test.jsx` (update fixtures), new `NotificationPanel.test.jsx`

**Interfaces:**
- Consumes: the `NotificationDTO` shape of Task 1 and the chat contract of Tasks 4 to 6.
- Produces: `notificationText(notification): string`, a Greek sentence per type from `params` (use the `greek-persona` skill for the final wording of the 13 templates); unknown type or missing params returns the neutral fallback `Έχετε μια νέα ειδοποίηση.` and never throws.
- Produces: `getMessages(projectId, { page = 0, size = 50 } = {})`, `getConversations(): Promise<Array>` in `ChatServices.jsx`.
- `NotificationPanel` renders `notificationText(n)` and the timestamp via `new Date(n.timestamp).toLocaleString('el-GR')`. `Chat.jsx` already uses `new Date(message.timestamp)`, which parses the ISO format; its optimistic message keeps `toISOString()`.

- [ ] **Step 1: Write failing tests:** `notificationText` for every `NotificationType` with realistic params (assert the exact Greek string chosen in the template), `unknownTypeReturnsFallback`, `missingParamsReturnsFallback`, `legacyNotificationWithEnglishMessageIsNotShown` (a row with `params: {}` shows the fallback); `ChatServices.test.js`: `getMessages passes page and size as query params`, `getConversations calls /api/conversations`.
- [ ] **Step 2: Run** `npx vitest run src/utils src/services/__tests__/ChatServices.test.js src/components/__tests__` from `frontend/`. Expected: FAIL.
- [ ] **Step 3: Implement** per Interfaces.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(notifications): build Greek notification text on the client`.

### Task 8: Logging cleanup, live audit, results

**Files:**
- Modify: `service/EmailService.java` (3 `System.out/err` → SLF4J logger), `scripts/audit/live_audit.py`, `docs/audit/2026-11-audit.md` (new section 9), this plan (tick boxes)

- [ ] **Step 1: Replace** the `System.out/err` calls in `EmailService` with `private static final Logger log` (SLF4J); do not log email bodies or addresses at INFO. Run `./mvnw test -Dtest=EmailServiceTest`. Expected: PASS.
- [ ] **Step 2: Adapt `live_audit.py`** to the new contract: NT-03 passes when the notification has `type` and a non-empty `params` and no `message`; N-xx unchanged; C-05 expects 409 with `code == CHAT_UNAVAILABLE`; C-08 unchanged. Add a check for `?size=0` (400) and for the unknown notification id (404).
- [ ] **Step 3: Full suites once:** `./mvnw test` and, in `frontend/`, `npx vitest run`. Expected: all PASS; record the counts.
- [ ] **Step 4: Rebuild the stack** (`docker compose up -d --build`) and run `python3 scripts/audit/live_audit.py`. Expected: 0 FAIL among N-xx, NT-xx, C-xx; only 2γ items remain.
- [ ] **Step 5: Write section 9** in the audit doc (test counts, audit counts, anything unexpected) and tick this plan.
- [ ] **Step 6: Commit** `test(audit): align the live audit with the phase 2b contract` and, separately, `refactor(email): log through SLF4J instead of System.out`. Suggest `/compact` or a fresh session before 2γ.

---

## Self-review

- Spec coverage: N-01 → T3; N-02 → T3; N-03 → T3; N-04 → T3; N-06 → T3; N-09 → T3; NT-01 → T2; NT-03 → T1 + T7; C-02/03/04/05 → T4; C-06/07 → T5; C-08 → T6. NT-02 (debug endpoint) was already removed in 2α; Task 8 keeps its check green.
- Type consistency: `notify(User, NotificationType, Map<String,String>)`, `notifyAdmins(NotificationType, Map<String,String>)` and `IsoTime.format(LocalDateTime)` are used with these exact names in T2 to T6.
- Open decisions (change them before approval if you disagree): non-owner mark-as-read returns 403 (the audit's choice) rather than 404; chat allows reading in `IN_PROGRESS`/`COMPLETED` but sending only in `IN_PROGRESS`; ADMIN cannot read project chats; `message` is dropped from the notification API instead of kept alongside `params`.
