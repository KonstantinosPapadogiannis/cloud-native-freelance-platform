# Διορθώσεις 3-12, rebuild του :3020 και διαφορές του landing: πλάνο υλοποίησης

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Οι αποφάσεις 1-3 της 3-12 υλοποιούνται με TDD (ένα commit η καθεμία), το :3020 ξαναχτίζεται με backup, και η Φάση E ξεκινά με μια λίστα διαφορών του landing από το `design/v2-reference.png`.

**Architecture:** Οι αποφάσεις 1-2 ελέγχονται από το `expectSelectsFit` του `frontend/e2e/responsive.spec.ts`, που μετρά αν κάθε κλειστό select χωρά την πιο μακριά επιλογή του. Η απόφαση 3 είναι ένα prop `tone` στον `ConfirmDialog` και δύο κλάσεις Tailwind, με Vitest. Το rebuild ακολουθεί τη διαδικασία της Φάσης C: dump της βάσης, `git archive` export, `docker build`, νέο `override.yml`, πρώτα backend και μετά frontend.

**Tech Stack:** React 19, Tailwind v4, Vitest + Testing Library, Playwright, Docker Compose (project `ergohub-seed`), ImageMagick.

**Spec:** αποφάσεις 1-4 του owner της 3-12 (μνήμη `project_decisions_after_phase_d.md`, αντιγραμμένες παρακάτω) και η Φάση E του [2026-11-28-audit-closure.md](2026-11-28-audit-closure.md).

1. /talent: το select «Κατηγορία» πιάνει ολόκληρη γραμμή στα 768-1024px, αλλάζει μόνο το grid των φίλτρων (σήμερα θέλει 251px και έχει 151-215px).
2. Φίλτρα admin στα 320px: «Ελεύθερος επαγγελματίας» → «Επαγγελματίας», «Ειδοποίηση ασφαλείας» → «Ασφάλεια», μόνο μέσα στο φίλτρο.
3. `ConfirmDialog` με τόνο που δεν είναι καταστροφικός, ώστε το «Ολοκλήρωση» του admin/Projects να έχει το χρώμα του brand· `overscroll-behavior: contain` στον dialog· `text-wrap: balance` στο h3 του `ProjectRow`.
4. Rebuild του :3020 με backup πρώτα. Τρέχει backend `phase-c-684e0b4`, frontend `phase-c-612daba`. Το :3010 δεν αγγίζεται.
5. Φάση E, πρώτο μέρος: screenshots του landing από το :3020 δίπλα στο reference, desktop και mobile, και λίστα διαφορών (αριθμός, περιγραφή, προτεινόμενη ενέργεια). Σκόπιμες: κινούμενο accent, σειρά καρτών, λέξη στο sticker, πρόσθετες ενότητες. Σταματάμε στη λίστα.

## Global Constraints

- Μόνο στο `redesign`. Πριν από κάθε commit: `git branch --show-current`, `git status`, `git log --oneline -3`.
- Conventional Commits στα αγγλικά, θέμα ≤ 72 χαρακτήρες, body με τι και γιατί, κανένα AI attribution. Κανένα push.
- Εκτός commits: `docs/qa/`, `docs/seed/`, `.claude/`, `docs/superpowers/plans/2026-11-29-knowledge-rag-planning-prompt.md`. Γίνεται `git add` μόνο με ονόματα αρχείων.
- Κάθε Playwright run με `E2E_BASE_URL=http://localhost:3020 API_PROXY_TARGET=http://localhost:8098 E2E_ADMIN_USER=admin E2E_ADMIN_PASS=admin123` (το `E` παρακάτω). Ποτέ παράλληλα με `./mvnw verify`.
- Το :3010 δεν αγγίζεται. Στο :3020 τίποτα χωρίς backup.
- Κείμενο UI σε φυσικά ελληνικά, κώδικας και σχόλια στα αγγλικά.

## Review Focus

- /talent στα 1280px με ενεργό φίλτρο: το κουμπί «Καθαρισμός» παίρνει πλάτος από τη γραμμή των τεσσάρων στηλών· η «Κατηγορία» πρέπει να χωρά ακόμη (test στο Task 1).
- Οι υπόλοιπες επιλογές των admin φίλτρων στα 320px (καταστάσεις projects και αναφορών, «Κατάσταση λογαριασμού») δεν πρέπει να κόβονται μόλις φύγει η εξαίρεση κάτω από τα 640px (Task 2, E2E).
- Η σύντομη ετικέτα αλλάζει μόνο στο φίλτρο: η γραμμή χρήστη και ο πίνακας emails κρατούν το πλήρες κείμενο (Task 2, Vitest).
- Ο `ConfirmDialog` χωρίς `tone` μένει καταστροφικός: διαγραφή χρήστη και διαγραφή project δεν αλλάζουν χρώμα (Task 3, Vitest).
- Η σειρά εστίασης στο /talent μένει αναζήτηση → κατηγορία → πόλη → καθαρισμός σε κάθε πλάτος: καμία αλλαγή στη σειρά του DOM, κανένα `order` ή `grid-auto-flow: dense`.

---

### Task 1: /talent, η «Κατηγορία» σε δική της γραμμή στα 768-1279px

**Files:**
- Modify: `frontend/src/pages/public/Talent.tsx:62-96` (μόνο κλάσεις grid)
- Test: `frontend/e2e/responsive.spec.ts:180-206` (`expectSelectsFit`), `:257-260` (`checkRoute`), νέο test δίπλα στο «public header at 1024»

**Interfaces:**
- Produces: `expectSelectsFit(page: Page, selector: string): Promise<void>` και οι σταθερές `ADMIN_SELECTS = '[data-slot="filter-select"] select'`, `TALENT_SELECTS = 'form[role="search"] select'`. Το Task 2 αλλάζει μόνο τον έλεγχο πλάτους μέσα στο `expectSelectsFit`.

- [x] **Step 1: Failing E2E.** Το `expectSelectsFit` δέχεται `selector`. Το `checkRoute` περνά `` `${ADMIN_SELECTS}, ${TALENT_SELECTS}` `` στα runs με πραγματικό backend και μόνο `ADMIN_SELECTS` όταν το `name` αρχίζει με `long-` (οι κατηγορίες εκεί είναι 40 χαρακτήρες από το `longData.ts` και ένα κλειστό select δεν αναδιπλώνεται). Το σχόλιο πάνω από τη συνάρτηση γράφει τον νέο κανόνα. Νέο test `'/talent at 1280 with a filter on: the category still fits'`: μόνο στο project `responsive`, viewport 1280×800, ανοίγει `/talent?city=Αθήνα`, περιμένει το κουμπί `el.talent.clear` και καλεί `expectSelectsFit(page, TALENT_SELECTS)`.
- [x] **Step 2: Run, expect FAIL.** `cd frontend && $E npx playwright test e2e/responsive.spec.ts --project=responsive-768 --project=responsive-1024 -g "/talent"`. Αναμένεται soft failure `select option wider than its field` με `Κατηγορία: needs 251px, has 151px` (768) και `has 215px` (1024).
- [x] **Step 3: Grid.** Form: `grid-cols-1 md:grid-cols-[1fr_auto] xl:grid-cols-[2fr_minmax(max-content,1fr)_1fr_auto]`. Labels αναζήτησης και κατηγορίας: `md:col-span-full xl:col-auto`. Πόλη και «Καθαρισμός» μοιράζονται την τρίτη γραμμή στα md-lg. Το `minmax(max-content,1fr)` κρατά την κατηγορία στο πλάτος της μεγαλύτερης επιλογής από τα 1280 και πάνω. Τίποτε άλλο δεν αλλάζει.
- [x] **Step 4: Run, expect PASS.** Η ίδια εντολή, και μετά `--project=responsive-320 --project=responsive --project=responsive-1440 -g "/talent"` και `--project=responsive -g "at 1280"`. Όλα περνούν. Ένα screenshot στα 768 για έλεγχο με το μάτι.
- [x] **Step 5: Commit.** `git add frontend/src/pages/public/Talent.tsx frontend/e2e/responsive.spec.ts` → `fix(talent): give the category filter its own row on tablets`

### Task 2: σύντομες επιλογές στα admin φίλτρα

**Files:**
- Modify: `frontend/src/i18n/el.ts:909-930` (`app.admin.filters`), `frontend/src/pages/admin/Users.tsx:108`, `frontend/src/pages/admin/Emails.tsx:89`
- Test: `frontend/src/pages/admin/__tests__/AdminFilters.test.tsx`, `frontend/src/pages/admin/__tests__/Emails.test.tsx`, `frontend/e2e/responsive.spec.ts` (`expectSelectsFit`)

**Interfaces:**
- Produces: `el.app.admin.filters.roleOptions: Record<'ADMIN' | 'CLIENT' | 'FREELANCER', string>` = `{ ADMIN: 'Διαχειριστής', CLIENT: 'Πελάτης', FREELANCER: 'Επαγγελματίας' }` και `el.app.admin.filters.typeOptions` με τα ίδια κλειδιά και κείμενα με το `mailType`, εκτός από `SECURITY_NOTIFICATION: 'Ασφάλεια'`. Τα `el.app.roles` και `mailType` μένουν ως έχουν.

- [x] **Step 1: Failing tests.** Vitest: `'role filter uses the short freelancer label'` στο AdminFilters (option «Επαγγελματίας» μέσα στο select `f.role`, κανένα option «Ελεύθερος επαγγελματίας», και η γραμμή ενός FREELANCER χρήστη δείχνει ακόμη `el.app.roles.FREELANCER`)· `'type filter uses the short security label'` στο Emails (option «Ασφάλεια» μέσα στο select `f.type`, κανένα option «Ειδοποίηση ασφαλείας»). E2E: φεύγει το `if (page.viewportSize()!.width < 640) return;` και το σχόλιο του.
- [x] **Step 2: Run, expect FAIL.** `cd frontend && npx vitest run src/pages/admin/__tests__/AdminFilters.test.tsx src/pages/admin/__tests__/Emails.test.tsx` → τα δύο νέα tests αποτυγχάνουν. `$E npx playwright test e2e/responsive.spec.ts --project=responsive-320 -g "admin"` → `Ρόλος: needs …` και `Τύπος: needs …`.
- [x] **Step 3: Implement.** Τα δύο αντικείμενα στο `el.ts`, και τα `Users.tsx:108` και `Emails.tsx:89` διαβάζουν από αυτά.
- [x] **Step 4: Run, expect PASS.** Οι ίδιες εντολές, και το E2E επίσης με `--project=responsive`. Αν αποτύχει άλλη επιλογή στα 320px, σταματάμε και ρωτάμε τον owner.
- [x] **Step 5: Commit.** `git add` τα 6 αρχεία → `fix(admin): shorten two filter options so they fit at 320px`

### Task 3: τόνος του ConfirmDialog και δύο μικροδιορθώσεις

**Files:**
- Modify: `frontend/src/components/app/ConfirmDialog.tsx:8-23,64,84`, `frontend/src/pages/admin/Projects.tsx:139-149`, `frontend/src/components/app/ProjectRow.tsx:36`
- Test: `frontend/src/components/app/__tests__/ConfirmDialog.test.tsx`, `frontend/src/pages/admin/__tests__/Projects.test.tsx`, νέο `frontend/src/components/app/__tests__/ProjectRow.test.tsx`

**Interfaces:**
- Produces: `ConfirmDialogProps.tone?: 'destructive' | 'brand'`, default `'destructive'`, περνά ως `variant` στο κουμπί επιβεβαίωσης. Το doc comment λέει πότε μπαίνει `brand`: για ενέργεια που δεν σβήνει δεδομένα.

- [x] **Step 1: Failing tests.** ConfirmDialog: `'confirmIsDestructiveByDefault'` (κουμπί επιβεβαίωσης με κλάση `bg-destructive`), `'brandToneForSafeActions'` (με `tone="brand"`: `bg-brand`, όχι `bg-destructive`), `'scrollStaysInTheDialog'` (το `alertdialog` έχει `overscroll-contain`). Projects: στο `completeAsksFirst` το κουμπί `t.completeProjectConfirm` έχει `bg-brand`, και στο delete test το `t.deleteProjectConfirm` κρατά `bg-destructive`. ProjectRow: `'titleIsBalanced'`, μέσα σε `MemoryRouter`, το heading επιπέδου 3 έχει `text-balance`.
- [x] **Step 2: Run, expect FAIL.** `cd frontend && npx vitest run src/components/app/__tests__/ConfirmDialog.test.tsx src/components/app/__tests__/ProjectRow.test.tsx src/pages/admin/__tests__/Projects.test.tsx`
- [x] **Step 3: Implement.** Prop `tone`· `overscroll-contain` στο `AlertDialog.Content`· `tone="brand"` στην ολοκλήρωση του Projects· `text-balance` στο h3 του ProjectRow.
- [x] **Step 4: Run, expect PASS.** Η ίδια εντολή. Μετά πλήρης σουίτα `npx vitest run` (807 + τα νέα, όλα πράσινα), `npm run lint`, `npx tsc -b --noEmit`.
- [x] **Step 5: Commit.** `fix(ui): brand tone for safe confirms, contain dialog scroll`

### Task 4: rebuild του :3020

**Files:** κανένα στο repo. Εκτός repo: `~/Downloads/GitHub/ergohub-backups/seed-copy-before-<S>-<YYYYMMDD-HHMM>/`, `~/Downloads/GitHub/ergohub-seed-src/<S>/`, `~/Downloads/GitHub/ergohub-seed-stack/override.yml` (+ `override.yml.bak-684e0b4`).

Από το 684e0b4 άλλαξε το backend (79d50d4, χωρίς migration) και το frontend. Assistant, knowledge και MCP δεν άλλαξαν, οπότε το `services.sh` μένει ως έχει. `<S>` = το short SHA του HEAD μετά το Task 3.

- [x] **Step 1: Backup.** Dump `pg_dump -Fc` από το `ergohub-seed-postgres-1` στο `db.dump`, με stderr στο `err.txt`, όπως στο `seed-copy-before-phase-c-20261202-2147`. Έλεγχος: `err.txt` κενό, `pg_restore -l db.dump` δείχνει τους πίνακες. Καταγράφουμε και τα πλήθη `users`, `projects`, `messages`.
- [x] **Step 2: Export και build.** `git archive <S>` στο `ergohub-seed-src/<S>`. Build `ergohub-seed/backend:phase-e-<S>` και `ergohub-seed/frontend:phase-e-<S>` με τα `docker/Dockerfile.*`, το ίδιο context και τα ίδια labels με τα images `phase-c-*` (έλεγχος με `docker image inspect`). Logs στο `ergohub-seed-src/build-{backend,frontend}-<S>.log`.
- [x] **Step 3: Switch.** `cp override.yml override.yml.bak-684e0b4`, νέα tags στο `override.yml` και μια γραμμή σχολίου με το rollback. `compose.sh up -d backend`, αναμονή για healthy, μετά `compose.sh up -d frontend`.
- [x] **Step 4: Smoke.** `:3020/` 200, `:8098/api/public/categories` 200, login admin 200, ίδια πλήθη με το Step 1 (εκτός `auth_sessions`). Το :3010 ανέγγιχτο (`docker ps` χωρίς αλλαγές στα containers του).
- [x] **Step 5: E2E.** `$E npx playwright test --project=a11y --project=a11y-mobile --project='responsive*'` με output στο scratchpad. Αναμένεται: όλα περνούν εκτός από το keyboard «/» light. Καμία άλλη αποτυχία δεν θεωρείται γνωστή.

### Task 5: Φάση E, διαφορές του landing

**Files:** εκτός commits, στο `docs/qa/phase-e/`: `desktop-side-by-side.png`, `mobile-side-by-side.png`, `differences.md`. Το script των screenshots στο scratchpad.

- [x] **Step 1: Screenshots.** Με το Playwright του `frontend/`, light, `reducedMotion: 'reduce'`: (α) το :3020 `/` σε 1600×1100, ίδιο κάδρο με το `design/v2-reference.png` (1600×1100), και full page· (β) mobile 375×812 του :3020 και του `design/v2.html` (δεν υπάρχει mobile PNG, οπότε reference είναι το HTML από το οποίο βγήκε το PNG), viewport και full page.
- [x] **Step 2: Side by side.** `magick` με `+append`, ετικέτα πάνω από κάθε μισό («reference» / «:3020»), ένα αρχείο ανά συσκευή.
- [x] **Step 3: Λίστα.** `differences.md`: πίνακας `# | Περιοχή | Διαφορά | Σκόπιμη; | Πρόταση`. Οι τέσσερις γνωστές σημειώνονται σκόπιμες με πρόταση «μένει». Κάθε άλλη διαφορά (τυπογραφία, αποστάσεις, χρώματα, περιεχόμενο, sticker, header, CTA) με συγκεκριμένη πρόταση.
- [x] **Step 4: Σταματάμε.** Ο owner αποφασίζει για κάθε γραμμή. Tick στο audit-closure plan («Screenshots δίπλα δίπλα…») και σε αυτό το πλάνο, commit `docs(plan): …` μόνο των δύο αρχείων πλάνων, ενημέρωση μνήμης, prompt για το επόμενο session.
