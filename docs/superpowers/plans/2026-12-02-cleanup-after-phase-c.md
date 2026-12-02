# Καθαρισμός μετά τη Φάση C, πλάνο υλοποίησης

> **Για όποιον εκτελεί το πλάνο:** χρησιμοποίησε το superpowers:executing-plans, inline, χωρίς subagents. Τα βήματα έχουν checkbox (`- [ ]`). Δεν υλοποιείται τίποτα πριν από την έγκριση του owner.

**Στόχος:** Κλείνουν τα πέντε μικρά ευρήματα που άφησε η Φάση C, το καθένα με το test που το πιάνει, ώστε το responsive E2E να περνά και στο landscape.

**Αρχιτεκτονική:** Τέσσερις διορθώσεις στο frontend (lightbox, `border-solid`, `FilterSelect`, `data-slot` στον διάλογο αδράνειας) και μία στο backend (escape στο `LIKE` του `MailHistoryService`). Κανένα νέο component, κανένα νέο endpoint.

**Stack:** Spring Boot με `ApiTestBase` και MockMvc, React με Vitest, Playwright στο dev server (:5174) με proxy στο backend του :3020.

**Πηγή:** [2026-12-02-c-admin-screens.md](2026-12-02-c-admin-screens.md), ενότητα «Μετά τη Φάση C», και το handoff της 2-12.

## Αποφάσεις

Οι γραμμές με **(owner)** εγκρίθηκαν μαζί με το πλάνο στις 2-12: πέντε commits, και το `PanelLoading` μπαίνει στο Task 5. Τα deferred minors μένουν εκτός.

| Θέμα | Απόφαση |
|---|---|
| Commits **(owner)** | Πέντε commits, ένα ανά εύρημα, όχι ένα. Το CLAUDE.md ζητά μία λογική αλλαγή ανά commit, και τα πέντε αγγίζουν διαφορετικά αρχεία (ένα είναι backend). Συν ένα για το πλάνο και ένα για το tick. |
| Lightbox σε landscape | Στα 812×375 η εικόνα παίρνει `max-h-[75vh]` (281px) και μαζί με τίτλο, περιγραφή και κουμπιά ξεπερνά τα 343px που μένουν μέσα στο `p-4`. Το εσωτερικό `div` γίνεται `flex max-h-full flex-col` και η εικόνα `min-h-0` (κρατά το `max-h-[75vh]` και το `object-contain`): μικραίνει όσο χρειάζεται και τα κουμπιά μένουν πάντα στην οθόνη. Σε portrait και desktop δεν αλλάζει τίποτα, γιατί εκεί χωράνε ήδη. |
| `border-solid` | Φεύγει από τις έξι λίστες κλάσεων (`Markdown.tsx` ×4, `PolicyBody.tsx` ×2). Το θέμα έχει χρώμα `solid`, οπότε η κλάση βάζει και `border-color: var(--color-solid)` και τα διαχωριστικά βγαίνουν σε πλήρες μελάνι, όπως στο `c43ddd4`. Το preflight δίνει ήδη `border-style: solid`. Ένα Vitest guard απαγορεύει την κλάση σε όλο το `src`. |
| `FilterSelect` | Μέτρηση στα 812, 768 και 1440: το `sm:w-52` αφήνει 168px για κείμενο. Στο `/admin/users` το «Ρόλος» έχει επιλογή 209px και στο `/admin/emails` το «Τύπος» 194px, άρα κόβονται. Γίνεται `sm:w-auto sm:min-w-52`: το select παίρνει το πλάτος της μεγαλύτερης επιλογής, με κάτω όριο τα 13rem που έχει σήμερα. |
| `_` και `%` στον παραλήπτη | Νέο `private static String likeLiteral(String s)` στο `MailHistoryService` που κάνει escape τα `\`, `%`, `_` με `\`. Το `cb.like(..., pattern, '\\')` δηλώνει ρητά τον χαρακτήρα escape, ώστε να μη βασίζεται στην προεπιλογή της βάσης. |
| Διάλογος αδράνειας | Το `Overlay` και το `Content` του `IdleSessionGuard` παίρνουν `data-slot="idle-session-overlay"` και `data-slot="idle-session-content"`, όπως ο `ConfirmDialog` στο `612daba`. |
| `PanelLoading` **(owner)** | Βρέθηκε στο grep για το ίδιο πρόβλημα: το `<p data-ui="v2" role="status">` του `AssistantLauncher.tsx:61` δεν έχει `data-slot`, άρα όσο κατεβαίνει ο κώδικας του βοηθού το «φορτώνει» είναι ψηλό όσο η οθόνη. Πρόταση: `data-slot="assistant-loading"` στο Task 5, με E2E που καθυστερεί το chunk του `AssistantPanel`. Χωρίς «ναι» μένει εκτός. |
| Deferred minors της Φάσης C | Κόκκινο κουμπί «Ολοκλήρωση», `overscroll-behavior: contain` στον `ConfirmDialog`, `text-wrap: balance` στο `h3` του `ProjectRow`. Εκτός πλάνου μέχρι να τα εγκρίνεις. |

## Global Constraints

- Branch `redesign`, Conventional Commits στα αγγλικά, χωρίς AI attribution, χωρίς push. Πριν από κάθε commit: `git branch --show-current`, `git status`, `git log --oneline -3`. Τα `docs/qa/`, `docs/seed/` και `.claude/` μένουν εκτός commits.
- UI στα ελληνικά. Κώδικας, σχόλια και commits στα αγγλικά. Κανένα κείμενο του UI δεν αλλάζει σε αυτό το πλάνο.
- Τα E2E τρέχουν στο dev server (:5174) με `API_PROXY_TARGET=http://localhost:8098`. Δεν χρειάζεται rebuild για να ελεγχθεί καμία διόρθωση.
- Το :3010 δεν αγγίζεται. Rebuild του :3020 μόνο με «ναι» του owner, πρώτα backup στο `ergohub-backups/`.
- Tests: το αρχείο που αγγίζεις. Πλήρης σουίτα μία φορά, στο Task 6.
- Η Φάση 0 (rotation των secrets) είναι του owner.

## Review Focus

1. Lightbox με πολύ ψηλή εικόνα και μακριά περιγραφή στα 812×375: τα τρία κουμπιά μένουν ολόκληρα στην οθόνη. Το πιάνει το υπάρχον `expectLightboxUsable` στο project `responsive-landscape`.
2. `FilterSelect` κάτω από το `sm` (320 και 375): το πεδίο είναι πλήρους πλάτους, και αν μια επιλογή δεν χωρά ούτε εκεί, χρειάζεται αλλαγή κειμένου. Το νέο `expectSelectsFit` τρέχει σε όλα τα projects. Αν αποτύχει μόνο εκεί, το αναφέρεις και δεν αλλάζεις κείμενο χωρίς έγκριση.
3. Αναζήτηση παραλήπτη με `\` (π.χ. `k\s`): ταιριάζει κυριολεκτικά. Μέσα στο test του Task 4.
4. Διάλογος αδράνειας στα 375px: όχι κενός χώρος κάτω από τα κουμπιά. Το test του Task 5 τρέχει στο project `responsive`.
5. Η αφαίρεση του `border-solid` δεν σβήνει κανένα διαχωριστικό: το preflight δίνει `border-style: solid`, και το `Emails.tsx` δουλεύει ήδη έτσι. Έλεγχος με ένα screenshot της πολιτικής με πίνακα στο Task 2.

---

### Task 1: lightbox σε landscape

**Files:**
- Modify: `frontend/src/pages/public/FreelancerProfile.tsx:47-48`
- Test: `frontend/e2e/responsive.spec.ts` (υπάρχον `expectLightboxUsable`, χωρίς αλλαγή)

- [x] **Step 1: Δες το test να αποτυγχάνει.** Στο `frontend`: `API_PROXY_TARGET=http://localhost:8098 npx playwright test e2e/responsive.spec.ts --project=responsive-landscape -g "freelancers"`. Αναμενόμενο: FAIL στο `light` και στο `dark` με `lightbox button` και ratio κάτω από 1.
- [x] **Step 2: Διόρθωση.** Οι κλάσεις των Αποφάσεων στο `div` και στο `img`.
- [x] **Step 3: Τρέξε ξανά**, και με `--project=responsive --project=responsive-1440`. Αναμενόμενο: PASS παντού.
- [x] **Step 4: Commit.** `fix(profile): keep the lightbox controls on screen in landscape`.

### Task 2: `border-solid`

**Files:**
- Create: `frontend/src/styles/__tests__/border-style.test.ts`
- Modify: `frontend/src/components/assistant/Markdown.tsx:27,31,49,60`, `frontend/src/pages/policies/PolicyBody.tsx:84,89`

- [x] **Step 1: Γράψε το guard.** `test('no class list uses border-solid, which also sets the colour named "solid"')`. Διαβάζει αναδρομικά με `readdirSync(src, { recursive: true })` κάθε `.ts`/`.tsx` εκτός από τα `__tests__`, και κρατά τα αρχεία όπου ένα string literal περιέχει την κλάση: `` /(["'`])(?:(?!\1).)*\bborder-solid\b(?:(?!\1).)*\1/ ``. Το σχόλιο του `Emails.tsx` δεν έχει εισαγωγικό πριν από τη λέξη, άρα δεν πιάνεται. `expect(offenders).toEqual([])`.
- [x] **Step 2: Τρέξε το.** `npx vitest run src/styles/__tests__/border-style.test.ts`. Αναμενόμενο: FAIL με τα `Markdown.tsx` και `PolicyBody.tsx`.
- [x] **Step 3: Διόρθωση.** Σβήνεις το `border-solid` από τις έξι λίστες, τίποτε άλλο.
- [x] **Step 4: Τρέξε ξανά το guard** και τα `Markdown`/`PolicyBody` tests (`npx vitest run Markdown PolicyBody border-style`). Αναμενόμενο: PASS. Ένα screenshot μιας πολιτικής με πίνακα στο :5174, light, για να φανεί ότι τα διαχωριστικά είναι αχνά.
- [x] **Step 5: Commit.** `fix(ui): drop border-solid so table and quote borders keep their colour`.

### Task 3: `FilterSelect`

**Files:**
- Modify: `frontend/src/components/app/FilterBar.tsx:22`
- Test: `frontend/e2e/responsive.spec.ts`

**Interfaces:**
- Produces: `async function expectSelectsFit(page: Page): Promise<void>` στο `responsive.spec.ts`, που καλείται στο `checkRoute` μετά το `expectWordsWhole`.

- [x] **Step 1: Γράψε το helper.** Για κάθε ορατό `select`: γραμματοσειρά από `getComputedStyle`, πλάτος της μεγαλύτερης επιλογής με `canvas.measureText`, χώρος = `clientWidth` μείον τα δύο padding. `expect.soft(tooLong, 'select option wider than its field').toEqual([])`, όπου `tooLong` είναι οι ετικέτες των select που δεν χωράνε, με τα δύο νούμερα.
- [x] **Step 2: Τρέξε το.** `API_PROXY_TARGET=http://localhost:8098 npx playwright test e2e/responsive.spec.ts --project=responsive-1440 -g "long strings.*/admin/"`. Αναμενόμενο: FAIL στο `/admin/users` (Ρόλος) και στο `/admin/emails` (Τύπος).
- [x] **Step 3: Διόρθωση.** `sm:w-52` → `sm:w-auto sm:min-w-52`.
- [x] **Step 4: Τρέξε ξανά**, και με `--project=responsive --project=responsive-320 --project=responsive-landscape --project=responsive-768`. Αναμενόμενο: PASS. Για αποτυχία μόνο στα 320/375, βλ. Review Focus 2.
- [x] **Step 5: Commit.** `fix(admin): size filter selects to their longest option`.

### Task 4: `_` και `%` στην αναζήτηση παραλήπτη

**Files:**
- Modify: `src/main/java/dit/hua/gr/backend/service/MailHistoryService.java:51-54`
- Test: `src/test/java/dit/hua/gr/backend/api/MailApiIT.java`

- [x] **Step 1: Γράψε το test.** `@ParameterizedTest void recipientWildcardsMatchLiterally(String query, String expected)`. Αποθηκεύει `a_b@example.test`, `axb@example.test`, `100%off@example.test`, `100xoff@example.test`, `back\slash@example.test` και ελέγχει ότι επιστρέφεται μόνο το `expected`:

  | query | expected |
  |---|---|
  | `?recipient=a_b` | `a_b@example.test` |
  | `?recipient=_` | `a_b@example.test` |
  | `?recipient=100%25` | `100%off@example.test` |
  | `?recipient=%25` | `100%off@example.test` |
  | `?recipient=k%5Cs` | `back\slash@example.test` |

- [x] **Step 2: Τρέξε το.** `./mvnw -q test -Dtest=MailApiIT`. Αναμενόμενο: FAIL στις πέντε γραμμές (τα `_` και `%` ταιριάζουν με όλα, το `k\s` με κανένα).
- [x] **Step 3: Διόρθωση.** Το `likeLiteral` και το `cb.like` με `'\\'`, όπως στις Αποφάσεις.
- [x] **Step 4: Τρέξε ξανά το `MailApiIT`.** Αναμενόμενο: PASS, και το `filtersEachWay` χωρίς αλλαγή.
- [x] **Step 5: Commit.** `fix(mail): match % and _ literally in the recipient search`.

### Task 5: διάλογος αδράνειας

**Files:**
- Modify: `frontend/src/components/app/IdleSessionGuard.tsx:20-22` (και `AssistantLauncher.tsx:61` μόνο με «ναι»)
- Test: `frontend/e2e/responsive.spec.ts`

- [x] **Step 1: Γράψε το test.** `test('the idle-session warning is only as tall as its content')`, ίδιο σχήμα με το test του διαλόγου διαγραφής (μόνο στο project `responsive`). Μετά το `serveLongData`, ένα `page.route('**/api/session', ...)` απαντά `{ idleTimeoutSeconds: 1800, expiresInSeconds: 90 }`, ώστε η προειδοποίηση να ανοίξει αμέσως (ανοίγει 120 s πριν από τη λήξη). Ανοίγει το `/admin/projects` ως ADMIN, περιμένει το `alertdialog` με `data-state="open"` και τα animations, και ελέγχει `≤ 25` px κάτω από το τελευταίο κουμπί.
- [x] **Step 2: Τρέξε το.** `API_PROXY_TARGET=http://localhost:8098 npx playwright test e2e/responsive.spec.ts --project=responsive -g "idle-session"`. Αναμενόμενο: FAIL με εκατοντάδες px κενό.
- [x] **Step 3: Διόρθωση.** Τα δύο `data-slot` των Αποφάσεων, με το ίδιο σχόλιο όπως στον `ConfirmDialog`.
- [x] **Step 4: Τρέξε ξανά**, και το `npx vitest run IdleSessionGuard`. Αναμενόμενο: PASS.
- [x] **Step 5 (μόνο με «ναι»): `PanelLoading`.** Test `the assistant loading note is only as tall as its text`: `page.route('**/AssistantPanel.tsx*', ...)` καθυστερεί 2 s το module, κλικ στο άνοιγμα του βοηθού, το `role="status"` με το `el.states.loading` έχει ύψος κάτω από 80px. FAIL, `data-slot="assistant-loading"`, PASS.
- [x] **Step 6: Commit.** `fix(ui): keep the idle-session warning only as tall as its content` (και `PanelLoading` στο ίδιο, αφού είναι η ίδια αιτία, αν εγκριθεί).

### Task 6: τελικός έλεγχος

- [x] **Step 1: Πλήρης σουίτα.** `./mvnw verify`, και στο `frontend` `npx vitest run`, `npx tsc -b`, `npm run lint`. Αναμενόμενο: backend 1068 (1063 + οι 5 γραμμές του νέου test), frontend 807, όλα πράσινα.
- [x] **Step 2: E2E στο background** (περίπου 12 λεπτά): `E2E_BASE_URL=http://localhost:3020 API_PROXY_TARGET=http://localhost:8098 E2E_ADMIN_USER=admin E2E_ADMIN_PASS=admin123 npx playwright test e2e/a11y.spec.ts e2e/keyboard.spec.ts e2e/responsive.spec.ts`. Αναμενόμενο: τα δύο failures του landscape lightbox φεύγουν. Το keyboard «/» light είναι γνωστό οριακό timeout και δεν διορθώνεται εδώ.
- [ ] **Step 3: Rebuild του :3020** μόνο αν το πεις (εκκρεμεί, 2-12). Τίποτα από τα παραπάνω δεν το χρειάζεται.
- [x] **Step 4: Tick** σε αυτό το πλάνο και στην ενότητα «Μετά τη Φάση C» του `2026-12-02-c-admin-screens.md`. Commit: `docs(plan): mark the post-phase-C cleanup done`.
