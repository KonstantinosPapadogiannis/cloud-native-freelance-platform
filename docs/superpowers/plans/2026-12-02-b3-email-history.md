# Φάση B3: ιστορικό email στον admin, πλάνο υλοποίησης

> **Για όποιον εκτελεί το πλάνο:** χρησιμοποίησε το superpowers:executing-plans. Τα βήματα έχουν checkbox (`- [ ]`). Δεν υλοποιείται τίποτα πριν την έγκριση του owner.

**Στόχος:** Ο admin βλέπει σε δική του σελίδα κάθε email που έστειλε η πλατφόρμα (παραλήπτης, θέμα, τύπος, ημερομηνία, επιτυχία ή αποτυχία), με σελιδοποίηση και φίλτρα στο backend, χωρίς να φτάνει ποτέ σε αυτόν το κείμενο ή ο σύνδεσμος επαναφοράς.

**Αρχιτεκτονική:** Ένα endpoint `GET /api/mail` με `PageDTO<MailSummary>` αντικαθιστά τα τέσσερα σημερινά (`/all`, `/sent`, `/failed`, `/user/{email}`). Τα φίλτρα χτίζονται με JPA `Specification`, ώστε όσα λείπουν να μη γίνονται παράμετροι `null` (η Postgres δεν βρίσκει τον τύπο τους). Η σελίδα `/admin/emails` ζητά από τον server κάθε σελίδα, με τα ίδια `FilterBar`, `Pager`, `ListState` που έχουν οι υπόλοιπες σελίδες admin.

**Stack:** Spring Boot, Spring Data JPA, Flyway, JUnit με το `ApiTestBase`, React με Vitest, Playwright.

**Πηγή:** [2026-11-28-audit-closure.md](2026-11-28-audit-closure.md), ενότητα B3, και η απαίτηση ασφαλείας της B2 στο ίδιο αρχείο.

## Αποφάσεις

| Θέμα | Απόφαση |
|---|---|
| Παλιά endpoints | Αφαιρούνται και τα τέσσερα. Σήμερα δεν τα καλεί κανείς: ούτε το frontend, ούτε το `ergohub-mcp`, ούτε ο βοηθός ή το `knowledge` (έλεγχος 2-12, ξαναγίνεται στο Task 1). Το `/user/{email}` έβαζε και email στο URL, άρα στα access logs. |
| Παράμετροι | `status` = `sent` ή `failed`, `recipient` = κομμάτι του email χωρίς διάκριση πεζών-κεφαλαίων, `type` = όνομα του `MailType`, `page` από 0, `size` από 1 έως 50 (default 20). Κενό ή απόν φίλτρο σημαίνει «όλα». Οτιδήποτε άλλο: `400 VALIDATION_FAILED` από `ApiException`, όχι από τη μετατροπή του Spring. |
| Σειρά | Νεότερο πρώτο: `sentAt desc, id desc`. Το `id` κρατά σταθερή τη σελιδοποίηση όταν δύο emails έχουν ίδια ώρα. |
| Ώρα | Το `Mail.sentAt` μένει `LocalDateTime` στη βάση. Το `MailSummary.sentAt` γίνεται `Instant` με τη ζώνη του JVM που το έγραψε (`atZone(ZoneId.systemDefault())`), όπως τα νεότερα DTO. Αλλιώς ο browser το διαβάζει ως τοπική ώρα και το `formatDateTime` το μετατοπίζει. |
| Πεδία απόκρισης | `id, recipient, subject, mailType, sentAt, sent`. Το `content` δεν βγαίνει ποτέ. |
| Index | `V28__mails_sent_at_index.sql`: `(sent_at DESC, id DESC)`. Το `Freelance-rag` φτάνει στο V26, άρα δεν συγκρούεται. |
| Οθόνη | Πίνακας, όχι κάρτες: είναι log και διαβάζεται γραμμή γραμμή. Αναφορές: η λίστα emails του Resend και το Activity του Postmark. Και τα δύο βάζουν πρώτο τον παραλήπτη, την κατάσταση ως ετικέτα με κείμενο (όχι μόνο χρώμα), το θέμα κομμένο σε μία γραμμή, την ώρα στο τέλος, τα φίλτρα πάνω από τον πίνακα και τη σελιδοποίηση κάτω. Η πυκνότητα ταιριάζει σε admin που ψάχνει ένα συγκεκριμένο αποτυχημένο email. |

## Global Constraints

- Branch `redesign`, ένα commit ανά λογική αλλαγή, Conventional Commits στα αγγλικά, χωρίς AI attribution, χωρίς push.
- UI στα ελληνικά, κώδικας, σχόλια και commits στα αγγλικά.
- Το κείμενο του email, το token και ο σύνδεσμος επαναφοράς δεν φτάνουν σε απόκριση API ούτε σε log.
- Μόνο `ADMIN`: `401` χωρίς σύνδεση, `403` για κάθε άλλο ρόλο.
- Tests: η κλάση ή το αρχείο που αγγίζεις. Πλήρης σουίτα μία φορά στο Task 4.
- Το :3010 δεν αγγίζεται. Ο έλεγχος στον browser γίνεται στο :3020 μόνο με έγκριση του owner (Task 4).

## Review Focus

1. Ο admin γράφει το email με άλλα κεφαλαία ή μόνο ένα κομμάτι του (`READER`, `@example`): πρέπει να βρει τις γραμμές (Task 1, `filtersEachWay`).
2. Ο admin είναι στη σελίδα 3 και αλλάζει φίλτρο: πρέπει να γυρίσει στη σελίδα 1, όχι να δει άδεια σελίδα 3 (Task 3, `filterChangeGoesBackToFirstPage`).
3. Η ώρα στην οθόνη πρέπει να είναι η ώρα Αθήνας της αποστολής, και σε JVM με UTC (Task 1, `sentAtCarriesItsZone`).
4. Αποτυχημένη αποστολή όπου το μήνυμα της εξαίρεσης περιέχει τον σύνδεσμο: ούτε η απόκριση ούτε η αποθηκευμένη γραμμή τον περιέχουν (Task 2).
5. Φίλτρο που δεν βγάζει τίποτα: η μπάρα φίλτρων μένει, για να το αλλάξει ο admin, και το μήνυμα είναι «κανένα αποτέλεσμα», όχι «δεν έχει σταλεί κανένα email» (Task 3, `emptyStatesDiffer`).

---

### Task 1: σελιδοποιημένο endpoint με φίλτρα

**Files:**
- Create: `src/main/java/dit/hua/gr/backend/service/MailHistoryService.java`
- Create: `src/main/resources/db/migration/V28__mails_sent_at_index.sql`
- Modify: `src/main/java/dit/hua/gr/backend/controller/MailController.java` (ολόκληρο)
- Modify: `src/main/java/dit/hua/gr/backend/dto/MailSummary.java`
- Modify: `src/main/java/dit/hua/gr/backend/repository/MailRepository.java`
- Test: `src/test/java/dit/hua/gr/backend/api/MailApiIT.java` (ξαναγράφεται), `src/test/java/dit/hua/gr/backend/api/PermissionMatrixIT.java` (γραμμές 67 και 76)

**Interfaces:**
- Produces: `GET /api/mail?status=&recipient=&type=&page=&size=` → `PageDTO<MailSummary>` με `items, page, size, total, totalPages`.
- Produces: `record MailSummary(Long id, String recipient, String subject, MailType mailType, Instant sentAt, boolean sent)`.

- [ ] **Step 1: Έλεγχος καλούντων.** `rg -n "api/mail" --glob '!**/node_modules/**' --glob '!target/**'` στο `Freelance` και στο `../ergohub-mcp`. Αναμενόμενο: μόνο ο controller, τα δύο IT και έγγραφα. Όποιο έγγραφο αναφέρει τα παλιά paths ενημερώνεται στο ίδιο commit. Αν βρεθεί κώδικας που τα καλεί, σταματάς και το λες στον owner.

- [ ] **Step 2: Failing tests στο `MailApiIT`.** Βοηθητικό `save(recipient, type, sent, sentAt)`. Κάθε test ξεκινά με `mails.deleteAll()`.
  - `historyIsNewestFirstAndPaged`: τρία emails με `sentAt` t1 < t2 < t3. `?page=0&size=2` → `items` [t3, t2], `total` 3, `totalPages` 2. `?page=1&size=2` → [t1].
  - `historyNeverCarriesTheText`: σώμα `PRIVATE-BODY`. Η απόκριση δεν το περιέχει. Τα πεδία της γραμμής είναι ακριβώς `id, recipient, subject, mailType, sentAt, sent`.
  - `sentAtCarriesItsZone`: το `sentAt` τελειώνει σε `Z` και ισούται με `saved.getSentAt().atZone(ZoneId.systemDefault()).toInstant().toString()`.
  - `filtersEachWay` (`@ParameterizedTest`), με `reader@example.test` VERIFICATION sent, `reader@example.test` PASSWORD_RESET failed, `other@example.test` SECURITY_NOTIFICATION sent:
    `status=failed` → 1, `status=sent` → 2, `recipient=READER` → 2, `recipient=@example` → 3, `type=PASSWORD_RESET` → 1, `recipient=other&status=failed` → 0, `recipient=%20%20` (μόνο κενά) → 3.
  - `rejectsBadInput` (`@ParameterizedTest`): `page=-1`, `size=0`, `size=51`, `status=bogus`, `type=NOPE` → `400` με `code` `VALIDATION_FAILED`.
  - Στο `PermissionMatrixIT`, `/api/mail/all` γίνεται `/api/mail` (anon 401, freelancer 403). Πρόσθεσε και τη γραμμή `client` → 403 αν λείπει.

- [ ] **Step 3: Τρέξε και δες να αποτυγχάνουν.** `./mvnw -q verify -Dit.test=MailApiIT -Dtest=none -Dsurefire.failIfNoSpecifiedTests=false`. Αναμενόμενο: FAIL, το `/api/mail` δεν υπάρχει.

- [ ] **Step 4: Υλοποίηση.**
  - `MailRepository extends JpaRepository<Mail, Long>, JpaSpecificationExecutor<Mail>`. Οι δύο παλιές μέθοδοι φεύγουν αν δεν τις χρησιμοποιεί κανείς άλλος.
  - `MailHistoryService.search(String status, String recipient, String type, int page, int size): PageDTO<MailSummary>`. Έλεγχοι όπως στο `PublicDirectoryService.search` (`MAX_PAGE_SIZE = 50`). Κενά και κενά-μόνο φίλτρα αγνοούνται. Το `recipient` γίνεται `trim().toLowerCase(Locale.ROOT)` και ταιριάζει με `lower(recipient) like %…%`. `PageRequest.of(page, size, Sort.by(DESC, "sentAt").and(Sort.by(DESC, "id")))`.
  - `MailController`: ένα `@GetMapping` με `@PreAuthorize("hasRole('ADMIN')")`. Όλες οι παράμετροι `@RequestParam(required = false) String`, εκτός από `page` (default 0) και `size` (default 20).
  - `MailSummary.from(Mail)` μετατρέπει το `sentAt` σε `Instant` όπως λένε οι Αποφάσεις. Το Javadoc για το κείμενο που δεν βγαίνει μένει.
  - V28: `CREATE INDEX IF NOT EXISTS idx_mails_sent_at ON mails (sent_at DESC, id DESC);`

- [ ] **Step 5: Τρέξε `MailApiIT` και `PermissionMatrixIT`.** Αναμενόμενο: PASS.

- [ ] **Step 6: Commit.** `feat(mail): page and filter the admin email history`. Στο σώμα: τα τέσσερα endpoints αντικαταστάθηκαν, γιατί το `sentAt` έγινε `Instant`, το index.

### Task 2: ο σύνδεσμος επαναφοράς δεν φτάνει στο ιστορικό

**Files:**
- Test: `src/test/java/dit/hua/gr/backend/api/MailApiIT.java`

**Interfaces:**
- Consumes: `GET /api/mail` από το Task 1, `EmailService.sendPasswordResetEmail(String to, String username, String resetToken)`.

- [ ] **Step 1: Test `resetLinkNeverReachesTheHistory`.** `@MockitoBean JavaMailSender` στην κλάση. Token `tok-SECRET-123`. Δύο κλήσεις του πραγματικού `EmailService.sendPasswordResetEmail`: μία με επιτυχή αποστολή, μία με `doThrow(new MailSendException("link: .../reset-password?token=tok-SECRET-123"))`. Μετά `GET /api/mail`:
  - δύο γραμμές `PASSWORD_RESET`, μία `sent` true και μία false·
  - η απόκριση δεν περιέχει `tok-SECRET-123`, `reset-password` ή `token=`·
  - καμία αποθηκευμένη γραμμή (`mails.findAll()`) δεν έχει `tok-SECRET-123` στο `content`.

- [ ] **Step 2: Τρέξε `MailApiIT`.** Αναμενόμενο: PASS από την αρχή, αφού η B2 κόβει ήδη τον σύνδεσμο. Για να φανεί ότι το test πιάνει κάτι, άλλαξε προσωρινά το `MailSummary` ώστε να επιστρέφει και το `content`: πρέπει να αποτύχει. Επανάφερε την αλλαγή.

- [ ] **Step 3: Commit.** `test(mail): prove reset links never reach the admin history`.

### Task 3: σελίδα «Ιστορικό email»

**Files:**
- Create: `frontend/src/pages/admin/Emails.tsx`
- Create: `frontend/src/pages/admin/__tests__/Emails.test.tsx`
- Modify: `frontend/src/api/app.ts`, `frontend/src/api/appTypes.ts`
- Modify: `frontend/src/pages/admin/AdminRoutes.tsx`, `frontend/src/layouts/roleNav.tsx` (μετά τις Αναφορές, εικονίδιο `MailIcon`)
- Modify: `frontend/src/components/app/StatusPill.tsx` (tones `SENT` = του `APPROVED`, `FAILED` = του `DENIED`)
- Modify: `frontend/src/i18n/el.ts`
- Modify: `frontend/e2e/support/routes.ts` (`'emails'` στη λίστα του ADMIN)

**Interfaces:**
- Consumes: `GET /api/mail` από το Task 1.
- Produces: `getMails(query: MailQuery): Promise<Page<MailSummary>>` στο `api/app.ts`, με `Page` από το `api/types.ts`. `MailQuery = { status: '' | 'sent' | 'failed'; recipient: string; type: '' | MailType; page: number; size: number }`. Κενές τιμές δεν στέλνονται.

**Κείμενα** (στο `el.app.admin`, εκτός αν λέει αλλιώς):

| Κλειδί | Κείμενο |
|---|---|
| `nav.emails` | Email |
| `emailsTitle` | Ιστορικό email |
| `emailsEmpty` | Δεν έχει σταλεί ακόμη κανένα email. |
| `emailsCaption` | Τα email της πλατφόρμας, νεότερα πρώτα |
| `emailColumns` | Παραλήπτης, Θέμα, Τύπος, Ημερομηνία, Κατάσταση |
| `mailType` | VERIFICATION: Κατάσταση λογαριασμού · PASSWORD_RESET: Επαναφορά κωδικού · PROJECT_NOTIFICATION: Ειδοποίηση project · APPLICATION_NOTIFICATION: Ειδοποίηση αίτησης · SECURITY_NOTIFICATION: Ειδοποίηση ασφαλείας |
| `el.app.status.SENT` / `FAILED` | Στάλθηκε / Απέτυχε |
| `filters.emailsPlaceholder` | Email παραλήπτη |
| `filters.type` / `allTypes` | Τύπος / Όλοι οι τύποι |
| `filters.onlySent` / `onlyFailed` | Στάλθηκαν / Απέτυχαν |
| `filters.emailsCount(n)` | `${n} email` |

- [ ] **Step 1: Failing tests στο `Emails.test.tsx`** (`vi.mock('@/api/app')`, όπως το `Admin.test.tsx`):
  - `rendersTheHistory`: μία γραμμή `PASSWORD_RESET`, `sent: false`. Φαίνονται ο παραλήπτης, το θέμα, «Επαναφορά κωδικού», «Απέτυχε». Η πρώτη κλήση είναι `{ status: '', recipient: '', type: '', page: 0, size: 20 }`.
  - `filterChangeGoesBackToFirstPage`: `totalPages: 3`, δύο κλικ στο κουμπί επόμενης σελίδας του `Pager` (κείμενο από `el.app.pager`) (κλήση με `page: 2`), μετά «Απέτυχαν» στο φίλτρο κατάστασης. Η τελευταία κλήση έχει `status: 'failed', page: 0`.
  - `searchWaitsForTyping`: fake timers. Γράφεις `reader`. Πριν από 300 ms δεν υπάρχει νέα κλήση. Μετά από 300 ms υπάρχει ακριβώς μία με `recipient: 'reader'`.
  - `emptyStatesDiffer`: `total: 0` χωρίς φίλτρα → «Δεν έχει σταλεί ακόμη κανένα email.» Με φίλτρο → `filters.noMatches`, και το πεδίο αναζήτησης είναι ακόμη στην οθόνη.
  - `showsTheErrorState`: το `getMails` απορρίπτεται. Φαίνεται το σφάλμα του `ListState` με κουμπί επανάληψης.

- [ ] **Step 2: `npx vitest run src/pages/admin/__tests__/Emails.test.tsx`.** Αναμενόμενο: FAIL, η σελίδα δεν υπάρχει.

- [ ] **Step 3: Υλοποίηση `Emails.tsx`.**
  - `useAsync(() => getMails(query), [status, debouncedRecipient, type, page], { refreshMs: 30_000 })`. Η αναζήτηση περιμένει 300 ms. Κάθε αλλαγή φίλτρου βάζει τη σελίδα στο 1. Ο `Pager` μετρά από 1, ο server από 0.
  - Το `FilterBar` φαίνεται πάντα (Review Focus 5), με δύο `FilterSelect` (κατάσταση, τύπος) και `count = filters.emailsCount(total)`.
  - `<table>` μέσα σε `overflow-x-auto`, με `<caption className="sr-only">` και `<th scope="col">`. Το θέμα κόβεται σε μία γραμμή με `truncate` και ολόκληρο στο `title`. Ημερομηνία με `formatDateTime`, κατάσταση με `StatusPill`.
  - Πριν από το styling φόρτωσε `frontend-design` και `impeccable`. Πυκνότητα και τυπογραφία όπως στο `Users.tsx`, light και dark.

- [ ] **Step 4: Τρέξε το `Emails.test.tsx` και το `Admin.test.tsx`** (για το νέο στοιχείο στο μενού). Αναμενόμενο: PASS.

- [ ] **Step 5: Commit.** `feat(admin): add the email history page`.

### Task 4: τελικός έλεγχος

- [ ] **Step 1: Πλήρης σουίτα.** `./mvnw verify`, `npx vitest run`, `npx tsc -b`, `npm run lint` στο `frontend`. Αναμενόμενο: όλα πράσινα. Οι αριθμοί μπαίνουν στο handoff.
- [ ] **Step 2: Έγκριση owner για το :3020.** Ρωτάς πριν από κάθε build. Με «ναι»: backup της βάσης του αντιγράφου στο `ergohub-backups/`, build των images backend και frontend από το `redesign`, επανεκκίνηση backend και μετά frontend (`compose.sh`). Το Flyway φτάνει στο V28.
- [ ] **Step 3: Έλεγχος στο :3020.** Ένα screenshot desktop και ένα 375px στο `/admin/emails`, light και dark. Μετά `E2E_BASE_URL=http://localhost:3020 E2E_ADMIN_USER=admin E2E_ADMIN_PASS=admin123 npx playwright test e2e/a11y.spec.ts e2e/responsive.spec.ts` στο background (περίπου 12 λεπτά). Αν κάποιο test πέσει έξω από το `/admin/emails`, το αναφέρεις και δεν το διορθώνεις σε αυτή τη φάση.
- [ ] **Step 4: Tick.** Τα τρία checkbox της B3 στο `2026-11-28-audit-closure.md`. Commit `docs(plan): mark B3 email history done`.
