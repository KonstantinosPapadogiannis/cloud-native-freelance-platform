# Φάση A: εκκρεμότητες καθαρισμού, πλάνο υλοποίησης

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, στην ίδια συνεδρία, χωρίς subagents. Τα βήματα παρακολουθούνται με τα κουτάκια (`- [ ]`).

**Goal:** Αυτόματα tests για την ειδοποίηση `PROJECT_COMPLETED` και αφαίρεση των τεσσάρων παλιών aliases με `{username}`.

**Architecture:** Το task 1 προσθέτει μόνο tests σε υπάρχουσα συμπεριφορά. Στο task 2 μεταφέρεται πρώτα ο μοναδικός καλών (`scripts/audit/live_audit.py`) στα νέα endpoints. Μετά αφαιρούνται τα aliases μαζί με τους κανόνες του `SecurityConfig` και του nginx που υπάρχουν μόνο γι' αυτά.

**Tech Stack:** Spring Boot 3.4, JUnit 5 με MockMvc, Python 3 (live harness), nginx.

**Spec:** [2026-11-28-audit-closure.md](2026-11-28-audit-closure.md), Φάση A.

## Global Constraints

- Μόνο στο branch `redesign`. Πριν από κάθε commit τρέχει `git branch --show-current`.
- Ένα commit ανά λογική αλλαγή, Conventional Commits στα αγγλικά με σώμα, κανένα AI attribution, κανένα push χωρίς έγκριση.
- Καμία υπάρχουσα λειτουργία δεν χάνεται.
- Κριτήριο αποδοχής: «Τα παλιά URL δεν δίνουν 2xx σε κανέναν ρόλο, και η πλήρης σουίτα περνά.»
- Στο `git add` μπαίνουν μόνο τα αρχεία του task. Τα untracked (`.claude/`, `scripts/dev/seed_demo.py` κ.λπ.) μένουν εκτός.

## Review Focus

1. Χρήστης καλεί παλιό URL με το **δικό του** username: δεν παίρνει 2xx και δεν δημιουργείται αίτηση (task 2).
2. Τα υπόλοιπα `/api/freelancer/**` και `/api/client/**` (stats) κρατούν τους ελέγχους ρόλου (task 2, `PermissionMatrixIT` και `mvn verify`).
3. Αίτηση με CV από το νέο multipart endpoint χρησιμοποιεί πεδίο `cv`, όχι `cvFile`. Με λάθος όνομα η αίτηση περνά αθόρυβα χωρίς CV (task 2, harness).
4. Ο admin ολοκληρώνει project: ειδοποιείται μόνο ο client (task 1).
5. Αποτυχημένη ολοκλήρωση (403 ή 409) δεν δημιουργεί ειδοποίηση (task 1).

## Τι διαπιστώθηκε πριν από το πλάνο

| Πιθανός καλών | Αποτέλεσμα |
|---|---|
| `frontend/src`, `frontend/e2e` | κανένας |
| βοηθός, `../ergohub-mcp` | κανένας |
| `scripts/audit/live_audit.py` | καλεί και τα τέσσερα |
| `ApplicationApiIT` | δύο tests ειδικά για τα aliases |
| `SecurityConfig` | δύο κανόνες μόνο για τα aliases |
| `docker/nginx.conf` | δύο regex locations χωρίς `/api`, που δείχνουν σε διαδρομές ανύπαρκτες στο backend |
| `docs/sxediasi.md`, σχόλιο στο `UserService` | αναφορές σε κείμενο |

---

### Task 1: tests για το `PROJECT_COMPLETED`

**Files:**
- Test: `src/test/java/dit/hua/gr/backend/api/LifecycleNotificationIT.java`

**Interfaces:**
- Consumes: `createProject(client, status)`, `send(user, request, body)`, `notifications.findByUserOrderByTimestampDesc(user)`, `PUT /api/project/{id}/complete`.
- Το project των tests χρειάζεται ανατεθειμένο freelancer: `p.setFreelancer(freelancer); projects.save(p);` σε κατάσταση `IN_PROGRESS`.

- [x] **Step 1: Γράψε τα tests**

Ένας helper μετρά ανά χρήστη μόνο τις ειδοποιήσεις τύπου `NotificationType.PROJECT_COMPLETED`.

| Test | Ενεργεί | Παραλήπτης (ακριβώς 1) | Με 0 |
|---|---|---|---|
| `completionByTheFreelancerNotifiesOnlyTheClient` | freelancer | client | admin, freelancer, otherFreelancer |
| `completionByTheClientNotifiesOnlyTheFreelancer` | client | freelancer | admin, client, otherFreelancer |
| `completionByAnAdminNotifiesOnlyTheClient` | admin | client | admin, freelancer, otherFreelancer |
| `rejectedCompletionNotifiesNobody` | otherFreelancer (403), μετά client σε `APPROVED` project (409) | κανένας | όλοι |

Στα τρία πρώτα το test ελέγχει και τα params της μοναδικής ειδοποίησης, μέσα από το inbox του παραλήπτη:

```java
inbox(recipient)
        .andExpect(jsonPath("$[0].type").value("PROJECT_COMPLETED"))
        .andExpect(jsonPath("$[0].params.projectId").value(String.valueOf(p.getId())))
        .andExpect(jsonPath("$[0].params.projectTitle").value("Test project"));
```

- [x] **Step 2: Τρέξε τα tests**

Run: `./mvnw -q test -Dtest=LifecycleNotificationIT`
Expected: PASS, επειδή η συμπεριφορά υπάρχει ήδη.

- [x] **Step 3: Απόδειξε ότι τα tests μπορούν να αποτύχουν**

Βγάλε προσωρινά το `if` που αλλάζει παραλήπτη στο `ProjectController.markProjectAsCompleted` και ξανατρέξε.
Expected: FAIL στο `completionByTheClientNotifiesOnlyTheFreelancer`. Επανάφερε με `git checkout -- src/main/java/dit/hua/gr/backend/controller/ProjectController.java` και ξανατρέξε: PASS.

- [x] **Step 4: Commit**

`test(notifications): cover recipients of PROJECT_COMPLETED`

---

### Task 2: αφαίρεση των aliases

**Files:**
- Modify: `scripts/audit/live_audit.py` (γραμμές ~265-318 και ~413-414)
- Modify: `src/main/java/dit/hua/gr/backend/controller/ApplicationController.java:63-70,89-103,153-165`
- Modify: `src/main/java/dit/hua/gr/backend/config/SecurityConfig.java:59-60`
- Modify: `docker/nginx.conf:133-162`
- Modify: `docs/sxediasi.md:195-197`, `src/main/java/dit/hua/gr/backend/service/UserService.java:167` (η γραμμή του σχολίου για `apply/{username}`)
- Test: `src/test/java/dit/hua/gr/backend/api/RemovedEndpointsIT.java`, `ApplicationApiIT.java`

**Interfaces:**
- Consumes (υπάρχουν ήδη): `POST /api/projects/{projectId}/applications` (JSON `{"coverLetter": …}` ή multipart `coverLetter`, `cv`), `GET /api/me/applications`, `GET /api/me/project-applications`.

- [x] **Step 1: Μετάφερε το harness στα νέα endpoints**

- Κάθε `POST /project/{id}/apply/{user}` με `text/plain` γίνεται `POST /projects/{id}/applications` με `body={"coverLetter": …}`.
- AP-06: `POST /projects/{p1id}/applications`, πεδίο αρχείου `cv`. Το record απαιτεί και μη κενό `cvFilePath` στην απόκριση.
- N-06: `GET /me/applications` με το token του `fc`.
- AP-03, AP-09, AP-10 κρατούν τα ids τους (τα αναφέρει το audit) και ελέγχουν ότι το παλιό URL δεν δίνει 2xx: `s in (403, 404)`, με περιγραφή «removed alias».

Run: `python3 -m py_compile scripts/audit/live_audit.py`
Expected: καμία έξοδος.

- [x] **Step 2: Commit**

`chore(audit): call the current application endpoints from the harness`

- [x] **Step 3: Γράψε το test που αποτυγχάνει**

`RemovedEndpointsIT.usernameAliasesAreGone`: ένας admin, ένας client, ένας freelancer και ένα `APPROVED` project του client. Κάθε χρήστης καλεί τα τέσσερα URL με το **δικό του** username (το `with-cv` ως multipart με `coverLetter`):

```
POST /api/project/{id}/apply/{username}
POST /api/project/{id}/apply/{username}/with-cv
GET  /api/freelancer/{username}/my-applications
GET  /api/client/{username}/my-applications
```

Assertions: κάθε status ανήκει στο `{403, 404}`, ο freelancer παίρνει 404 στα δύο `apply` και στο `/api/freelancer/...`, ο client 404 στο `/api/client/...`, και `applications.findByProject(p)` είναι κενό.

- [x] **Step 4: Δες το να αποτυγχάνει**

Run: `./mvnw -q test -Dtest=RemovedEndpointsIT`
Expected: FAIL στο `usernameAliasesAreGone` με status 201 ή 200.

- [x] **Step 5: Αφαίρεσε τα aliases**

- `ApplicationController`: φεύγουν `applyAlias`, `applyWithCvAlias`, `getApplicationsByFreelancer`, `getApplicationsByClient` και `currentUserMatching`.
- `SecurityConfig`: φεύγουν οι matchers `/api/project/{projectId}/apply/{username}` και `/api/client/*/my-applications`. Οι `/api/freelancer/**` και `/api/client/**` μένουν.
- `ApplicationApiIT`: φεύγουν τα `aliasWithOtherUsernameReturns403` και `aliasWithOwnUsernameWorks`. Η κάλυψη μένει στα `applyCreatesApplicationForTheCaller` και `meEndpointsListOnlyOwnApplications`.
- `docker/nginx.conf`: φεύγουν τα δύο `location ~ … my-applications` και το σχόλιό τους.
- `docs/sxediasi.md`: `POST /projects/{projectId}/applications`, `GET /me/project-applications`, `GET /me/applications`.

- [x] **Step 6: Δες τα tests να περνούν**

Run: `./mvnw -q test -Dtest='RemovedEndpointsIT,ApplicationApiIT,PermissionMatrixIT,CvCompleteReportIT'`
Expected: PASS.

Run: `grep -rnE "apply/\{|my-applications" src/main docker frontend/src scripts docs/sxediasi.md`
Expected: μόνο τα τρία αρνητικά checks (AP-03, AP-09, AP-10) στο harness.

- [x] **Step 7: Commit**

`refactor(applications)!: remove the username-in-path aliases`, με `BREAKING CHANGE:` στο σώμα και τα νέα endpoints.

---

### Task 3: κλείσιμο της φάσης

**Files:**
- Modify: `docs/audit/2026-11-audit.md` (γραμμές AP-03, N-08, και στον πίνακα 13.3 «Ειδοποίηση PROJECT_COMPLETED» και «Αφαίρεση των παλιών aliases»)
- Modify: `docs/superpowers/plans/2026-11-28-audit-closure.md` (κουτάκια της Φάσης A)

- [x] **Step 1:** `./mvnw verify`. Expected: BUILD SUCCESS, 0 failures.
- [x] **Step 2:** `cd frontend && npx vitest run`. Expected: όλα περνούν.
- [x] **Step 3:** Rebuild `backend` και `frontend` στο :3010 με την εντολή της μνήμης του project, και `restart frontend` ώστε να διαβαστεί το νέο `nginx.conf`. Expected: `docker compose … exec frontend nginx -t` επιτυχές, και το `http://localhost:3010` δίνει 200 (με `curl --retry-all-errors`).
- [x] **Step 4:** Playwright στο background (~15 λεπτά) με τον τοπικό λογαριασμό admin. Expected: όλα περνούν. Ό,τι αποτύχει αναφέρεται με την έξοδό του.
- [x] **Step 5:** Audit: AP-03 → `RemovedEndpointsIT.usernameAliasesAreGone`, N-08 → `LifecycleNotificationIT`, και οι δύο γραμμές του 13.3 γίνονται ✓. Τσεκάρισμα των κουτιών.
- [x] **Step 6:** Commit `docs(audit): close the phase A items`.
- [x] **Step 7:** Αναφορά, prompt για νέα συνεδρία, αίτημα έγκρισης για push.

## Εκτός πλάνου

- Το `live_audit.py` δεν εκτελείται ζωντανά: γράφει χρήστες `audit_*` και projects στη βάση του :3010. Τρέχει μόνο αν το ζητήσει ο owner, ιδανικά σε καθαρή βάση.
- Τα υπόλοιπα παλιά `location` του `docker/nginx.conf` χωρίς `/api` (`/user`, `/project`, `/chat` κ.λπ.) δεν πειράζονται.
- Όταν ο admin ολοκληρώνει project, ο freelancer δεν ειδοποιείται. Τα tests καταγράφουν τη σημερινή συμπεριφορά. Αλλαγή της είναι ξεχωριστή απόφαση.
