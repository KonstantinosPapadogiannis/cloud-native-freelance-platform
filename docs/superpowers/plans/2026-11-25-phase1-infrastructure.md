# Φάση 1: υποδομή frontend — πλάνο υλοποίησης

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Το frontend περνά από CRA σε Vite, με Vitest, Tailwind v4, shadcn/ui, τα tokens του v2, κοινό axios client και layout shells, ενώ οι παλιές σελίδες δείχνουν και δουλεύουν ακριβώς όπως πριν.

**Architecture:** Πρώτα «φωτογραφίζουμε» τις παλιές σελίδες με Playwright πάνω στο σημερινό CRA build. Αυτές οι εικόνες είναι το κριτήριο ότι τίποτα δεν άλλαξε. Μετά αλλάζουμε ένα κομμάτι τη φορά (tests, build, store, API client, styles, components), και σε κάθε commit η εφαρμογή χτίζεται, τα tests περνούν και οι παλιές σελίδες μένουν ίδιες. Το νέο design system ζει μόνο μέσα σε στοιχεία με `data-ui="v2"` και δεν αγγίζει το παλιό CSS· το global preflight του Tailwind μπαίνει στη Φάση 3, όταν φεύγει το παλιό CSS.

**Tech Stack:** Vite 8.3.8, @vitejs/plugin-react 6.3.0, Vitest 5.1.1 (+ @vitest/coverage-v8 5.1.1, jsdom 31.0.1), Testing Library (react 16.3.x, jest-dom 6.x, user-event 14.x), TypeScript 5.9.3 με `allowJs`, ESLint 9 flat config, Tailwind CSS 4.3.5 (`@tailwindcss/vite`), shadcn 4.23.0 (Radix, lucide-react), @fontsource-variable/commissioner και @fontsource-variable/inter (η τρέχουσα έκδοση τη μέρα της εγκατάστασης, κλειδωμένη στο `package-lock.json`), @playwright/test 1.65.1. Μένουν: React 19, Redux Toolkit 2.5, axios 1.7, react-router-dom 7, framer-motion 12.

**Spec:** `design/PROMPT-redesign.md` (κυρίως «Stack» και «Φάσεις», σημείο 1) και το εγκεκριμένο πλάνο `~/.claude/plans/design-prompt-redesign-md-hazy-puppy-of-349ead1e-4629-49ed-97f6-a74d3ab049f6.md`, ενότητα «Φάση 1». Οπτική αναφορά: `design/v2.html`, `design/v2-reference.png`.

## Global Constraints

- Git: δουλειά μόνο στο `redesign`. Πριν από κάθε commit: `git branch --show-current` και σταματάς αν τυπώσει `main`. Χωρίς `Co-Authored-By` ή οποιαδήποτε αναφορά σε AI. Conventional Commits στα αγγλικά, προστακτική, θέμα ≤ 72 χαρακτήρες, body με το τι και το γιατί. Ένα λογικό βήμα ανά commit. Κανένα push.
- «Keep every existing feature. Never fabricate data in the UI; everything comes from the backend.»
- Κείμενα UI σε φυσικά ελληνικά, μόνο από το `src/i18n/el.ts`. Κώδικας, σχόλια και commits στα αγγλικά.
- Node ≥ 22.12 (απαίτηση του Vite 8: `^20.19.0 || >=22.12.0`). Τοπικά: Node 22.22.2, npm 10.9.7.
- Tokens του v2, αυτολεξεί: `--bg #F3F0EA`, `--ink #141210`, `--accent #FF6B35`, `--lime #D7F25C`, radius 20/24px, pill buttons. Fonts: Commissioner 800 για τίτλους, Inter για κείμενο.
- framer-motion μόνο για μικρές, σκόπιμες κινήσεις. Όχι μωβ gradients, glow ή glassmorphism.
- Τα ονόματα των npm scripts που καλεί το Jenkins μένουν ίδια: `build`, `lint`, `lint:fix`, `test:ci`, `test:integration`, `test:integration:coverage`. Το coverage γράφεται στο `frontend/coverage/` (το αρχειοθετεί το Jenkins).
- Τοπικό stack: `docker compose -p ergohub -f docker/docker-compose.yml -f ../ergohub-local.yml up -d postgres minio mailhog backend frontend` από τη ρίζα του repo. Frontend :3010, backend :8088. Δεν σβήνουμε volumes.
- Σημείο αναφοράς σήμερα (CRA, μετρημένο στις 25-11-2026): 24 test suites, 271 tests, όλα πράσινα. `react-scripts build` περνά. `npm run lint` βγάζει 102 errors, όλα σε υπάρχοντα αρχεία.

## Review Focus

1. **Το παλιό CSS «στάζει» στα νέα components ή το αντίστροφο.** Το `index.css` έχει `* { font-family: Poppins }` και `body { display: flex; ... }`, και 9 ακόμη global selectors (h2, input, footer κ.λπ.) υπάρχουν σε αρχεία του `styles/`. Επειδή το CSS χωρίς layer νικά το CSS του Tailwind που είναι σε layer, το Poppins θα έπαιρνε τη θέση του Commissioner παντού. Αναμενόμενο: οι παλιές σελίδες μένουν pixel-ίδιες και τα στοιχεία κάτω από `[data-ui="v2"]` παίρνουν μόνο τα νέα styles. Το καλύπτουν τα snapshots του Task 1 (ξανατρέχουν στα Tasks 3, 6, 7) και ο έλεγχος computed styles στο Task 8.
2. **Λάθος κωδικός στο login δεν είναι «λήξη συνεδρίας».** Ένα 401 από το `POST /api/login`, ή από αίτημα χωρίς token, δεν πρέπει να σβήνει token ούτε να κάνει redirect. Test στο Task 5.
3. **Σώμα σφάλματος που δεν είναι ProblemDetail.** Σήμερα το backend γυρίζει 403 με κενό body, και το nginx γυρίζει HTML σε 502. Αναμενόμενο: γενικό μήνυμα ανά status, χωρίς exception κατά το parsing. Tests στο Task 5.
4. **CORS μέσα από τον proxy του Vite.** Το backend δέχεται μόνο Origin `http://localhost:3000`, ενώ ο dev server τρέχει στη 5173. Αναμενόμενο: ο proxy αφαιρεί το header `Origin`, οπότε το Spring δεν το βλέπει ως CORS request. Έλεγχος με curl στο Task 3.
5. **Η σελίδα προεπισκόπησης `/dev/ui` δεν φτάνει σε production.** Αναμενόμενο: το `dist/` δεν περιέχει ούτε το route ούτε το chunk. Έλεγχος με grep στο Task 8.

---

## Δομή αρχείων

| Αρχείο | Ευθύνη |
|---|---|
| `frontend/playwright.config.ts` | δύο projects: `legacy` (πάνω στο :3010) και `preview` (πάνω στον dev server) |
| `frontend/e2e/legacy.spec.ts` + `legacy.spec.ts-snapshots/` | snapshots και smoke των παλιών σελίδων |
| `frontend/e2e/global-setup.ts` | φτιάχνει και εγκρίνει πελάτη και freelancer μέσω API, αν υπάρχουν admin credentials |
| `frontend/e2e/preview.spec.ts` | έλεγχοι tokens, fonts και responsive στη `/dev/ui` |
| `frontend/vite.config.ts` | build, dev server, proxy, alias `@`, ρυθμίσεις Vitest |
| `frontend/tsconfig.json`, `frontend/src/vite-env.d.ts` | TypeScript με `allowJs` |
| `frontend/eslint.config.js` | ESLint 9 flat config |
| `frontend/index.html` | το entry του Vite (μεταφέρεται από το `public/`) |
| `frontend/src/config.ts` | `apiOrigin()` |
| `frontend/src/store/index.js` | το μοναδικό Redux store |
| `frontend/src/i18n/el.ts` | όλα τα κείμενα UI της φάσης |
| `frontend/src/i18n/errors.ts` | αντιστοίχιση `code`/status → μήνυμα |
| `frontend/src/api/client.ts` | κοινό axios instance, `ApiError`, χειρισμός λήξης συνεδρίας |
| `frontend/src/styles/tokens.css` | τα tokens του v2 ως CSS variables |
| `frontend/src/styles/app.css` | Tailwind (theme + utilities, χωρίς preflight), θέμα shadcn, base για το `[data-ui="v2"]` |
| `frontend/src/lib/utils.ts`, `frontend/src/components/ui/*` | shadcn |
| `frontend/src/layouts/PublicLayout.tsx`, `AppLayout.tsx`, `Logo.tsx` | layout shells |
| `frontend/src/pages/dev/UiPreview.tsx` | σελίδα προεπισκόπησης, μόνο σε dev |

Τα νέα αρχεία γράφονται σε TypeScript (`.ts`/`.tsx`). Τα υπάρχοντα `.js`/`.jsx` μένουν JavaScript· όσα έχουν JSX και τελειώνουν σε `.js` μετονομάζονται σε `.jsx` (με `git mv`, για να μείνει το ιστορικό), γιατί το Vite δεν διαβάζει JSX μέσα σε `.js`.

---

### Task 1: Playwright και snapshots των παλιών σελίδων (πάνω στο CRA)

Το Task γράφει τα tests που αποδεικνύουν ότι «οι παλιές σελίδες δουλεύουν όπως πριν». Τρέχει πριν από κάθε άλλη αλλαγή, ώστε τα baselines να βγουν από το σημερινό CRA build.

**Files:**
- Modify: `frontend/package.json` (devDependency `@playwright/test@1.65.1`, script `"e2e": "playwright test"`), `.gitignore` (`frontend/test-results/`, `frontend/playwright-report/`, `frontend/e2e/.auth/`)
- Create: `frontend/playwright.config.ts`, `frontend/e2e/global-setup.ts`, `frontend/e2e/legacy.spec.ts`
- Create (από το Playwright): `frontend/e2e/legacy.spec.ts-snapshots/*.png`

**Interfaces:**
- Produces: project `legacy` με `baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3010'`. Viewports: `desktop` 1600×1000 και `mobile` 375×812 (δύο projects: `legacy-desktop`, `legacy-mobile`). Το `globalSetup` γράφει το `e2e/.auth/accounts.json` = `{ client?: {username, password}, freelancer?: {username, password}, admin?: {username, password} }`. Το Task 8 προσθέτει το project `preview`.

- [ ] **Step 1: Έλεγξε ότι το stack τρέχει με το CRA image**

Run: `docker ps --format '{{.Names}} {{.Status}}' | grep ergohub` και `curl -s localhost:3010 | grep -o '/static/js/main[^"]*'`
Expected: τα containers `ergohub-*` είναι `Up` και η σελίδα φορτώνει `/static/js/main.*.js` (CRA). Αν το stack είναι σταματημένο, σήκωσέ το με την εντολή των Global Constraints.

- [ ] **Step 2: Εγκατάστησε το Playwright και τον browser**

Run: `cd frontend && npm i -D @playwright/test@1.65.1 && npx playwright install chromium`
Expected: τελειώνει χωρίς σφάλμα.

- [ ] **Step 3: Γράψε το `playwright.config.ts` και το `global-setup.ts`**

Config: `testDir: 'e2e'`, `fullyParallel: false`, `retries: 0`, `reporter: [['list'], ['html', { open: 'never' }]]`, `expect.toHaveScreenshot = { maxDiffPixelRatio: 0.01, animations: 'disabled' }`, τα δύο projects του Interfaces. `globalSetup`: αν υπάρχουν τα env `E2E_ADMIN_USER` και `E2E_ADMIN_PASS`, κάνει login ως admin, γράφει `e2e_cl_<HHMMSS>` (CLIENT) και `e2e_fl_<HHMMSS>` (FREELANCER) με `POST /api/register`, τους εγκρίνει με `PUT /api/user/{username}/verify` και γράφει το `accounts.json`. Αν λείπουν, γράφει `{}`. Δεν διαβάζει ποτέ αποθηκευμένα credentials από αρχεία του συστήματος.

- [ ] **Step 4: Γράψε το `legacy.spec.ts`**

```ts
const publicPages = [
  { name: 'home', path: '/' },
  { name: 'login', path: '/login' },
  { name: 'register', path: '/register' },
  { name: 'not-found', path: '/no-such-page' },
];

for (const p of publicPages) {
  test(`legacy ${p.name} looks the same`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(p.path);
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot(`${p.name}.png`, { fullPage: true });
    expect(errors).toEqual([]);
  });
}

test('legacy login form posts to /api/login', async ({ page }) => {
  // fill username + password with a non-existent user, submit,
  // assert a request to /api/login was sent and answered with status < 500
});

for (const role of ['client', 'freelancer', 'admin'] as const) {
  test(`legacy ${role} dashboard loads`, async ({ page }) => {
    // skip with reason 'set E2E_ADMIN_USER/E2E_ADMIN_PASS' when accounts.json has no entry
    // log in through the form, expect URL /<role>/dashboard,
    // expect the dashboard's main heading visible, no pageerror,
    // and every /api/* response during load has status < 500
  });
}
```

Τα κείμενα και οι selectors (heading ανά dashboard, πεδία της φόρμας) διαβάζονται από τα `Login.jsx` και `*Dashboard.jsx`. Αν μια παλιά σελίδα ρίχνει ήδη `pageerror` στο CRA, γράψε το μήνυμα σε λίστα `knownLegacyErrors` μέσα στο spec, με σχόλιο, και φιλτράρισέ το· η λίστα δεν μεγαλώνει σε επόμενα tasks.

- [ ] **Step 5: Γράψε τα baselines**

Run: `cd frontend && npx playwright test --project=legacy-desktop --project=legacy-mobile --update-snapshots`
Expected: 8 PNG στο `e2e/legacy.spec.ts-snapshots/` (4 σελίδες × 2 viewports). Τα tests των dashboards περνούν ή γίνονται skip με τον λόγο.

- [ ] **Step 6: Ξανατρέξε χωρίς update για να δεις ότι είναι σταθερά**

Run: `npx playwright test --project=legacy-desktop --project=legacy-mobile`
Expected: όλα PASS (ή skip για τα dashboards). Αν κάποιο snapshot αποτυγχάνει χωρίς καμία αλλαγή, η σελίδα δεν είναι ντετερμινιστική (π.χ. animation του framer-motion ή ημερομηνία): πρόσθεσε `mask` για το συγκεκριμένο στοιχείο ή περίμενε το τέλος της κίνησης, και ξανάγραψε το baseline.

- [ ] **Step 7: Commit**

```bash
git add .gitignore frontend/package.json frontend/package-lock.json frontend/playwright.config.ts frontend/e2e
git commit -m "test(e2e): add Playwright baseline for legacy pages" -m "Capture full-page snapshots of the public pages at 1600px and 375px
from the current CRA build, plus login and per-role dashboard smoke
tests. Later infrastructure changes must keep these unchanged."
```

---

### Task 2: Jest → Vitest (το build μένει CRA)

**Files:**
- Modify: `frontend/package.json` (scripts, devDependencies), `frontend/src/setupTests.js`, όλα τα αρχεία tests, `jenkins/Jenkinsfile-frontend-ansible:56`
- Rename (`git mv`): κάθε αρχείο test με JSX που τελειώνει σε `.js`, και το `src/__mocks__/react-router-dom.js`, → `.jsx`. Λίστα: `cd frontend && grep -lE "<[A-Za-z][A-Za-z0-9.]*[ />]" $(git ls-files 'src/*.js' 'src/**/*.js')`, χωρίς το `src/index.js` (το αναλαμβάνει το Task 3) και χωρίς αρχεία εκτός tests, που μένουν όπως είναι.
- Create: `frontend/vite.config.ts` (προς το παρόν μόνο `plugins` και `test`)
- Delete: `frontend/jest.config.js`, `frontend/.babelrc`

**Interfaces:**
- Produces: `vite.config.ts` με `test: { environment: 'jsdom', globals: true, setupFiles: ['./src/setupTests.js'], mockReset: true, include: ['src/**/*.{test,spec}.{js,jsx,ts,tsx}'], coverage: { provider: 'v8', reporter: ['text', 'lcov', 'html'], reportsDirectory: 'coverage', exclude: [/* ίδια με το collectCoverageFrom του jest.config.js */] } }`. Χωρίς coverage thresholds: το CRA αγνοούσε το `jest.config.js`, άρα το 80% δεν επιβαλλόταν ποτέ, και αν το ενεργοποιήσουμε τώρα σπάει το Jenkins.
- Scripts: `"test": "vitest"`, `"test:coverage": "vitest run --coverage"`, `"test:ci": "vitest run --coverage --passWithNoTests"`, `"test:integration": "vitest run integration"`, `"test:integration:coverage": "vitest run integration --coverage"`.

- [ ] **Step 1: Εγκατάσταση**

Run: `cd frontend && npm i -D vitest@5.1.1 @vitest/coverage-v8@5.1.1 jsdom@31.0.1 vite@8.3.8 @vitejs/plugin-react@6.3.0 && npm rm babel-jest @babel/preset-env @babel/preset-react @babel/plugin-proposal-private-property-in-object`

- [ ] **Step 2: Μεταφορά του `setupTests.js`**

`jest.` → `vi.`, `import '@testing-library/jest-dom/vitest'`. Το CRA εφάρμοζε **αυτόματα** το `src/__mocks__/react-router-dom.js` σε κάθε test (επειδή το `roots` του ήταν το `src/`). Το Vitest δεν το κάνει, οπότε πρόσθεσε στο setup `vi.mock('react-router-dom', () => import('./__mocks__/react-router-dom.jsx'))`. Το `mockReset: true` αντιστοιχεί στο `resetMocks: true` που είχε το CRA.

- [ ] **Step 3: Μεταφορά των tests**

Μετονομασίες με `git mv`, μετά `jest.` → `vi.` σε όλα. Δύο διαφορές του Vitest θέλουν προσοχή:
- Το `vi.mock` ανεβαίνει πάνω από τα imports, άρα ένα factory που χρησιμοποιεί μεταβλητή του αρχείου (π.χ. `const mockNavigate = vi.fn()`) σπάει με «Cannot access before initialization». Η μεταβλητή μπαίνει σε `vi.hoisted(() => ({ mockNavigate: vi.fn() }))`.
- Ένα factory που επιστρέφει μόνο named exports για module με default export (π.χ. `axios`) θέλει και `default`.

- [ ] **Step 4: Τρέξε όλα τα tests**

Run: `npm run test:ci`
Expected: `Test Files 24 passed (24)`, `Tests 271 passed (271)`, και φάκελος `coverage/lcov.info`. Αν κάποιο test αποτυγχάνει, διόρθωσε το test ή το mock, όχι τον κώδικα της εφαρμογής, και μην το σβήσεις ούτε το κάνεις skip. Έλεγξε ειδικά ότι τα 8 αρχεία με δικό τους `vi.mock('react-router-dom', ...)` υπερισχύουν του global mock: τα assertions τους στο `mockNavigate` πρέπει να περνούν.

- [ ] **Step 5: Τρέξε τα integration tests μόνα τους**

Run: `npm run test:integration`
Expected: `Test Files 4 passed (4)`.

- [ ] **Step 6: Έλεγξε ότι το CRA build δεν χάλασε**

Run: `CI=false npx react-scripts build && rm -rf build`
Expected: «The build folder is ready to be deployed».

- [ ] **Step 7: Jenkins**

Στο `jenkins/Jenkinsfile-frontend-ansible:56` το `npm test -- --coverage --watchAll=false` γίνεται `npm run test:ci` (το Vitest απορρίπτει το `--watchAll`).

- [ ] **Step 8: Commit**

```bash
git commit -m "test: migrate unit and integration tests from Jest to Vitest" -m "Run the existing 24 suites (271 tests) on Vitest with jsdom and v8
coverage. Keep the npm script names Jenkins calls, apply the
react-router-dom manual mock globally as CRA did, and rename test files
that contain JSX to .jsx. The CRA build is untouched in this commit."
```

---

### Task 3: CRA → Vite build

**Files:**
- Modify: `frontend/package.json`, `frontend/vite.config.ts`, `frontend/src/App.jsx` (μόνο αν χρειάζεται για imports), `frontend/src/services/ClientServices.jsx:119`, `frontend/src/components/ClientApplicationCard.jsx:164`
- Rename: `frontend/public/index.html` → `frontend/index.html`, `frontend/src/index.js` → `frontend/src/index.jsx`
- Create: `frontend/tsconfig.json`, `frontend/src/vite-env.d.ts`, `frontend/src/config.ts`, `frontend/src/__tests__/config.test.ts`, `frontend/eslint.config.js`
- Delete: `frontend/src/reportWebVitals.js`, `frontend/src/carco.config.js`, `frontend/src/tailwind.config.js`, `frontend/src/postcss.config.js`, `frontend/.eslintrc.json`, `frontend/.eslintignore`, το πεδίο `eslintConfig`, το πεδίο `proxy` και το `browserslist` του package.json
- Modify (deploy): `docker/Dockerfile.frontend`, `docker/Dockerfile.frontend.minikube` (`node:22-alpine`, `COPY --from=builder /app/dist`), `jenkins/Jenkinsfile-frontend`, `jenkins/Jenkinsfile-frontend-minikube`, `jenkins/Jenkinsfile-frontend-ansible` (`nodejs 'Node 22'`, `VITE_API_URL` αντί για `REACT_APP_API_URL`), `jenkins/README.md` (NodeJS 22), `kubernetes/frontend-deployment.yml:25`, `ansible/deploy-k8s-full.yml:299` (`VITE_API_URL`), `ansible/setup-vm.yml:8` (`node_version: "22"`)

**Interfaces:**
- Produces: `apiOrigin(): string` στο `src/config.ts`, που επιστρέφει `import.meta.env.VITE_API_URL || window.location.origin`. Alias `@` → `src/`. Scripts: `"dev": "vite"`, `"start": "vite"`, `"build": "vite build"`, `"preview": "vite preview"`, `"typecheck": "tsc --noEmit"`, `"lint": "eslint ."`, `"lint:fix": "eslint . --fix"`.
- Env του dev proxy: `API_PROXY_TARGET` (διαβάζεται με `loadEnv(mode, process.cwd(), '')`, default `http://localhost:8088`). Δεν έχει πρόθεμα `VITE_`, γιατί δεν πρέπει να μπει στο bundle.

- [ ] **Step 1: Γράψε το failing test του `apiOrigin`**

```ts
// src/__tests__/config.test.ts
afterEach(() => vi.unstubAllEnvs());

test('apiOrigin uses VITE_API_URL when set', () => {
  vi.stubEnv('VITE_API_URL', 'https://api.ergohub.test');
  expect(apiOrigin()).toBe('https://api.ergohub.test');
});

test('apiOrigin falls back to the page origin', () => {
  vi.stubEnv('VITE_API_URL', '');
  expect(apiOrigin()).toBe(window.location.origin);
});
```

- [ ] **Step 2: Τρέξε το και δες το να αποτυγχάνει**

Run: `npx vitest run src/__tests__/config.test.ts`
Expected: FAIL, το `../config` δεν υπάρχει.

- [ ] **Step 3: Υλοποίησε το `src/config.ts` και χρησιμοποίησέ το στα δύο σημεία που διαβάζουν `process.env.REACT_APP_API_URL`**

- [ ] **Step 4: Αντικατάστησε το CRA**

`npm rm react-scripts cra-template web-vitals && npm i -D typescript@5.9.3 @types/react@19 @types/react-dom@19 @types/node eslint@9 @eslint/js@9 globals eslint-plugin-react-hooks eslint-plugin-react-refresh typescript-eslint`.

- `index.html`: `<html lang="el">`, `<title>ErgoHub</title>`, `<meta name="description" content="ErgoHub: πλατφόρμα για freelancers και πελάτες στην Ελλάδα.">`, χωρίς `%PUBLIC_URL%` (γίνεται `/`), χωρίς τα σχόλια του CRA, και `<script type="module" src="/src/index.jsx"></script>` μέσα στο body.
- `src/index.jsx`: χωρίς `reportWebVitals`.
- `vite.config.ts`: `resolve.alias`, `build.outDir: 'dist'`, `server.proxy['/api'] = { target, changeOrigin: true, configure: (proxy) => proxy.on('proxyReq', (req) => req.removeHeader('origin')) }`, το ίδιο στο `preview.proxy`.
- `tsconfig.json`: `target ES2022`, `lib [ES2022, DOM, DOM.Iterable]`, `module ESNext`, `moduleResolution bundler`, `jsx react-jsx`, `allowJs true`, `checkJs false`, `strict true`, `noEmit true`, `skipLibCheck true`, `paths { "@/*": ["./src/*"] }`, `types ["vite/client", "vitest/globals"]`, `include ["src", "e2e", "vite.config.ts", "playwright.config.ts"]`.
- `eslint.config.js`: `@eslint/js` recommended, `react-hooks` recommended, `react-refresh` (`only-export-components`, warn), `typescript-eslint` recommended μόνο για `**/*.{ts,tsx}`, globals browser, και globals του Vitest για τα tests. Ignores: `dist`, `coverage`, `node_modules`, `playwright-report`, `test-results`. Οι κανόνες που παραβιάζουν τα υπάρχοντα αρχεία `.js/.jsx` γίνονται `warn` με override για αυτά τα αρχεία· τα νέα αρχεία `.ts/.tsx` μένουν με `error`.

- [ ] **Step 5: Build, tests, typecheck, lint**

Run: `npm run build && npm run test:ci && npm run typecheck && npm run lint`
Expected: το `dist/index.html` φορτώνει `/assets/index-*.js`. 25 test files, 273 tests πράσινα. Το `tsc` χωρίς σφάλματα. Το `eslint` τελειώνει με exit code 0 (warnings επιτρέπονται).

- [ ] **Step 6: Έλεγξε τον proxy και το CORS (Review Focus 4)**

Run: `npm run dev` στο background και μετά `curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost:5173/api/login -H 'Origin: http://localhost:5173' -H 'Content-Type: application/json' -d '{"username":"nobody","password":"x"}'` και το ίδιο με `-i` για να δεις το body.
Expected: status 401 ή 403 από το Spring, όχι body «Invalid CORS request». Σταμάτα τον dev server.

- [ ] **Step 7: Docker image και snapshots**

Run (από τη ρίζα): `docker compose -p ergohub -f docker/docker-compose.yml -f ../ergohub-local.yml build frontend && docker compose -p ergohub -f docker/docker-compose.yml -f ../ergohub-local.yml up -d frontend`, και μετά `cd frontend && npx playwright test --project=legacy-desktop --project=legacy-mobile`.
Expected: η :3010 σερβίρει `/assets/index-*.js`· όλα τα legacy tests PASS **χωρίς** update των snapshots.

- [ ] **Step 8: Δεν έμεινε τίποτα από το CRA**

Run: `git grep -n "REACT_APP_\|react-scripts\|%PUBLIC_URL%\|/app/build"`
Expected: κανένα αποτέλεσμα, εκτός από ιστορικά κείμενα στο `docs/`.

- [ ] **Step 9: Commit**

```bash
git commit -m "build: replace Create React App with Vite" -m "Move the entry to index.html, proxy /api to the backend in dev with
the Origin header stripped so Spring CORS accepts it, read the API
origin from VITE_API_URL, and switch ESLint to a flat config. Docker
images, Jenkins and Ansible move to Node 22 because Vite 8 needs
>=22.12, and copy dist/ instead of build/."
```

---

### Task 4: Ένα Redux store

**Files:**
- Rename: `frontend/src/redux/reducers/adminReducer.js` → `frontend/src/store/adminReducer.js`
- Modify: `frontend/src/store/index.js` (import από `./adminReducer`)
- Delete: `frontend/src/store/store.jsx`, `frontend/src/store/usersReducer.jsx` (μένει το `.js`, που είναι αυτό που φορτώνεται σήμερα και έχει και τα `SET_LOADING`/`SET_ERROR`), `frontend/src/redux/reducers/index.js`, ο φάκελος `frontend/src/redux/`
- Test: `frontend/src/store/__tests__/store.test.js`

**Interfaces:**
- Produces: `store` από το `src/store/index.js` με slices `users`, `projects`, `applications`, `auth`, `admin`. Οι επόμενες φάσεις προσθέτουν slices μόνο εδώ.

- [ ] **Step 1: Γράψε το test**

```js
import { store } from '../index';
import adminReducer from '../adminReducer';

test('the store exposes exactly the five slices', () => {
  expect(Object.keys(store.getState()).sort())
    .toEqual(['admin', 'applications', 'auth', 'projects', 'users']);
});

test('admin slice starts from the admin reducer initial state', () => {
  expect(store.getState().admin).toEqual(adminReducer(undefined, { type: '@@INIT' }));
});
```

- [ ] **Step 2: Τρέξε το**

Run: `npx vitest run src/store`
Expected: FAIL, το `../adminReducer` δεν υπάρχει.

- [ ] **Step 3: Κάνε τις μετακινήσεις και τις διαγραφές**

- [ ] **Step 4: Tests, build, κανένα import προς το παλιό path**

Run: `npx vitest run src/store && npm run test:ci && npm run build && git grep -n "redux/reducers\|store/store\|usersReducer.jsx" frontend/src`
Expected: PASS, 26 files / 275 tests πράσινα, build OK, το grep χωρίς αποτέλεσμα.

- [ ] **Step 5: Commit**

```bash
git commit -m "refactor(store): consolidate Redux setup into src/store" -m "Move the admin reducer next to the other slices and delete the unused
store.jsx, the duplicate usersReducer.jsx and the redux/reducers
combiner. The running store keeps the same five slices."
```

---

### Task 5: `el.ts` και κοινό axios client

Οι υπάρχοντες services **δεν** μεταφέρονται στο νέο client σε αυτή τη φάση. Τα 7 test files τους ελέγχουν κλήσεις στο `axios.get/post` με συγκεκριμένα headers, και η Φάση 2 αλλάζει έτσι κι αλλιώς τα endpoints. Η μεταφορά γίνεται στη Φάση 4, όταν ξαναγράφονται οι σελίδες.

**Files:**
- Create: `frontend/src/i18n/el.ts`, `frontend/src/i18n/errors.ts`, `frontend/src/api/client.ts`
- Test: `frontend/src/api/__tests__/client.test.ts`

**Interfaces:**
- Produces:
  - `el` (default και named export), `as const`, με τα κλειδιά παρακάτω.
  - `errorMessage(input: { code?: string | null; status?: number | null; network?: boolean }): string`. Σειρά: `network` → `el.errors.network`· γνωστό `code` → `el.errors.byCode[code]`· status 400/401/403/404/409/429 → `el.errors.byStatus[status]`· status ≥ 500 → `el.errors.byStatus[500]`· αλλιώς `el.errors.unknown`.
  - `api: AxiosInstance` με `baseURL: import.meta.env.VITE_API_URL ?? ''` και `Content-Type: application/json`.
  - `class ApiError extends Error { status: number | null; code: string | null; fields: Record<string, string> | null }`. Το `message` βγαίνει από το `errorMessage`.
  - `setSessionExpiredHandler(fn: () => void): void`. Ο default handler κάνει `localStorage.removeItem('token')` και `window.location.assign('/login?expired=1')`.
- Κανόνες του interceptor:
  - Request: αν `localStorage.getItem('token')` υπάρχει, βάζει `Authorization: Bearer <token>`.
  - Response error: διαβάζει `code` και `errors` (map πεδίο → μήνυμα) από το body **μόνο** αν το body είναι object. Κενό string, HTML ή οτιδήποτε άλλο δίνει `code: null`.
  - 401 καλεί τον handler μόνο αν το αίτημα είχε header `Authorization` και το URL δεν είναι `/api/login`. Τότε το μήνυμα είναι `el.errors.sessionExpired`.
  - Πάντα απορρίπτει με `ApiError`.

Κείμενα του `el.ts` για αυτή τη φάση (αυτολεξεί):

```ts
errors: {
  network: 'Δεν μπορέσαμε να συνδεθούμε. Έλεγξε τη σύνδεσή σου στο internet και δοκίμασε ξανά.',
  sessionExpired: 'Η σύνδεσή σου έληξε. Συνδέσου ξανά για να συνεχίσεις.',
  unknown: 'Κάτι πήγε στραβά. Δοκίμασε ξανά.',
  byStatus: {
    400: 'Κάποια στοιχεία δεν είναι σωστά. Έλεγξε τη φόρμα και δοκίμασε ξανά.',
    401: 'Χρειάζεται να συνδεθείς για να συνεχίσεις.',
    403: 'Δεν έχεις δικαίωμα για αυτή την ενέργεια.',
    404: 'Δεν βρήκαμε αυτό που ζήτησες. Μπορεί να έχει διαγραφεί.',
    409: 'Η ενέργεια δεν γίνεται στην τωρινή κατάσταση. Ανανέωσε τη σελίδα και δοκίμασε ξανά.',
    429: 'Έκανες πολλές προσπάθειες σε λίγο χρόνο. Περίμενε λίγο και δοκίμασε ξανά.',
    500: 'Κάτι πήγε στραβά από τη δική μας πλευρά. Δοκίμασε ξανά σε λίγο.',
  },
  byCode: {
    ACCOUNT_PENDING: 'Ο λογαριασμός σου περιμένει έγκριση από τον διαχειριστή.',
    NOT_PROJECT_OWNER: 'Μόνο ο πελάτης που δημοσίευσε το project μπορεί να το κάνει αυτό.',
    PROJECT_WRONG_STATE: 'Το project δεν βρίσκεται σε κατάσταση που επιτρέπει αυτή την ενέργεια.',
    APPLICATION_DUPLICATE: 'Έχεις ήδη κάνει αίτηση σε αυτό το project.',
  },
},
layout: {
  brandFirst: 'ergo',
  brandSecond: 'hub',
  mainNav: 'Κύρια πλοήγηση',
  skipToContent: 'Μετάβαση στο περιεχόμενο',
  openMenu: 'Άνοιγμα μενού',
  closeMenu: 'Κλείσιμο μενού',
  findTalent: 'Βρες ταλέντο',
  findWork: 'Βρες δουλειά',
  howItWorks: 'Πώς δουλεύει',
  login: 'Σύνδεση',
  signup: 'Ξεκίνα δωρεάν',
},
```

- [ ] **Step 1: Γράψε τα failing tests**

Το `setupTests.js` κάνει mock το `axios` παντού, οπότε το αρχείο ξεκινά με `vi.unmock('axios')`. Κάθε test περνά δικό του `adapter` στο request: ο helper `respond(status, data)` επιστρέφει adapter που για status < 400 κάνει resolve με `{ status, data, headers: {}, config }`, και για ≥ 400 κάνει reject με `new AxiosError('fail', 'ERR_BAD_RESPONSE', config, null, response)`. Ο helper `networkDown()` κάνει reject με `AxiosError` code `ERR_NETWORK` χωρίς response. Το `localStorage.getItem` είναι ήδη `vi.fn()` από το setup.

```ts
test('attaches the bearer token when one is stored', async () => {
  localStorage.getItem.mockReturnValue('abc');
  const seen = vi.fn(respond(200, {}));
  await api.get('/api/x', { adapter: seen });
  expect(seen.mock.calls[0][0].headers.Authorization).toBe('Bearer abc');
});

test('sends no Authorization header without a token', async () => { /* getItem → null; header undefined */ });

test('maps a known error code to its Greek message', async () => {
  await expect(api.put('/api/p/1', {}, { adapter: respond(409, { code: 'PROJECT_WRONG_STATE' }) }))
    .rejects.toMatchObject({ status: 409, code: 'PROJECT_WRONG_STATE', message: el.errors.byCode.PROJECT_WRONG_STATE });
});

test('falls back to the status message for an unknown code', async () => { /* 404 + { code: 'SOMETHING_NEW' } → byStatus[404] */ });
test('handles the empty 403 body the backend sends today', async () => { /* 403 + '' → code null, byStatus[403] */ });
test('handles an HTML 502 page from nginx', async () => { /* 502 + '<html>Bad Gateway</html>' → byStatus[500] */ });
test('reports a network failure', async () => { /* networkDown → status null, el.errors.network */ });
test('passes field errors through on 400', async () => { /* 400 + { errors: { title: 'x' } } → fields { title: 'x' } */ });

test('401 on an authenticated request ends the session', async () => {
  const onExpired = vi.fn();
  setSessionExpiredHandler(onExpired);
  localStorage.getItem.mockReturnValue('abc');
  await expect(api.get('/api/me', { adapter: respond(401, '') }))
    .rejects.toMatchObject({ status: 401, message: el.errors.sessionExpired });
  expect(onExpired).toHaveBeenCalledTimes(1);
});

test('401 from the login endpoint is not a session expiry', async () => {
  /* token present, POST /api/login → 401: onExpired not called, message byStatus[401] */
});
test('401 without a token is not a session expiry', async () => { /* getItem → null: onExpired not called */ });
```

- [ ] **Step 2: Τρέξε τα**

Run: `npx vitest run src/api`
Expected: FAIL, τα `../client` και `../../i18n/el` δεν υπάρχουν.

- [ ] **Step 3: Υλοποίησε τα `el.ts`, `errors.ts` και `client.ts`** σύμφωνα με το Interfaces.

- [ ] **Step 4: Τρέξε τα ξανά, μαζί με όλη τη σουίτα**

Run: `npx vitest run src/api && npm run test:ci && npm run typecheck && npm run lint`
Expected: 11 PASS στο `client.test.ts`, όλη η σουίτα πράσινη, typecheck και lint με exit 0.

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(api): add shared axios client with Greek error messages" -m "Introduce src/api/client.ts with a bearer-token interceptor, an
ApiError that maps the backend error code or HTTP status to a message
from the new src/i18n/el.ts, and a session-expiry handler that fires
only for authenticated requests. Existing services move to it in
Phase 4 together with their pages."
```

---

### Task 6: Tailwind v4, tokens και fonts, με απομόνωση του παλιού CSS

**Files:**
- Modify: `frontend/package.json`, `frontend/vite.config.ts` (plugin `tailwindcss()`), `frontend/src/index.jsx` (imports), `frontend/src/index.css`, `frontend/src/styles/auth.css:129`, `frontend/src/styles/header.css:2`, `frontend/src/styles/client dashboard/projectForm.css:19,32,44`, `frontend/src/styles/admin dashboard/adminDashboard.css:12`, `frontend/src/styles/freelancer dashboard/freelancerDashboard.css:90,150`, `frontend/src/styles/admin dashboard/cards.css:216`
- Create: `frontend/src/styles/tokens.css`, `frontend/src/styles/app.css`
- Test: `frontend/src/styles/__tests__/tokens.test.ts`

**Interfaces:**
- Produces: CSS variables στο `:root` (από το `tokens.css`):

| Variable | Τιμή | Πού εμφανίζεται στο v2 |
|---|---|---|
| `--bg` | `#F3F0EA` | φόντο σελίδας, chips |
| `--surface` | `#FFFFFF` | κάρτες, search, tags |
| `--ink` | `#141210` | κείμενο, σκούρο button |
| `--ink-2` | `#55504A` | nav links, lead |
| `--ink-3` | `#77716A` | δευτερεύον κείμενο στις κάρτες |
| `--accent` | `#FF6B35` | το `em` του hero |
| `--lime` | `#D7F25C` | logo, sticker, ένδειξη |
| `--night` | `#141210` | panel του βοηθού |
| `--night-2` | `#2A2622` | πεδίο μέσα στο σκούρο panel |
| `--night-ink` | `#CFC9C0` | κείμενο στο σκούρο panel |
| `--night-ink-2` | `#9D968C` | placeholder στο σκούρο panel |
| `--radius-sm` | `14px` | εικόνες μέσα σε κάρτες |
| `--radius-md` | `20px` | κάρτες |
| `--radius-lg` | `24px` | hero `em`, μεγάλες επιφάνειες |
| `--radius-pill` | `999px` | buttons, search, tags |
| `--shadow-hairline` | `0 1px 0 #0001` | search |
| `--shadow-float` | `0 20px 50px -20px #0003` | κάρτες που «αιωρούνται» |
| `--shadow-panel` | `0 30px 60px -20px #0006` | panel του βοηθού |
| `--font-display` | `'Commissioner Variable', system-ui, sans-serif` | τίτλοι, weight 800 |
| `--font-sans` | `'Inter Variable', system-ui, sans-serif` | κείμενο |

- Το `app.css` κάνει import **μόνο** `tailwindcss/theme.css` (layer theme) και `tailwindcss/utilities.css` (layer utilities), όχι το preflight, και μετά το `tokens.css`. Το `@theme inline` εκθέτει utilities: `bg-bg`, `bg-surface`, `text-ink`, `text-ink-2`, `text-ink-3`, `bg-brand` (= `var(--accent)`), `bg-lime`, `bg-night`, `font-display`, `font-sans`, `rounded-sm/md/lg/full`, `shadow-hairline/float/panel`. Ένα `@layer base` εφαρμόζεται **μόνο** στο `[data-ui="v2"]` και στα παιδιά του: `box-sizing: border-box`, `margin: 0`, `border: 0 solid`, `font-family: var(--font-sans)`, `color: var(--ink)`· και στο ίδιο το `[data-ui="v2"]`: `background: var(--bg)`, `min-height: 100dvh`.
- Απομόνωση του παλιού CSS: κάθε global selector των παραπάνω αρχείων τυλίγεται σε `:where(...)`, ώστε να μην αλλάξει η specificity του: `*:where(:not([data-ui="v2"], [data-ui="v2"] *))`, `h2:where(:not([data-ui="v2"] *))` κ.ο.κ., και για το body `body:where(:not(:has([data-ui="v2"])))`.
- Σειρά imports στο `index.jsx`: `@fontsource-variable/commissioner/wght.css`, `@fontsource-variable/inter/wght.css`, `./styles/app.css`, `./index.css`, `./App` (τα fonts φορτώνονται τοπικά, χωρίς κλήση σε Google Fonts· και τα δύο έχουν ελληνικό subset).

- [ ] **Step 1: Γράψε το failing test**

```ts
import tokens from '../tokens.css?raw';

test.each([
  ['--bg', '#F3F0EA'], ['--ink', '#141210'], ['--accent', '#FF6B35'], ['--lime', '#D7F25C'],
  ['--radius-md', '20px'], ['--radius-lg', '24px'], ['--radius-pill', '999px'],
])('token %s is %s', (name, value) => {
  expect(tokens).toMatch(new RegExp(`${name}:\\s*${value};`, 'i'));
});
```

- [ ] **Step 2: Τρέξε το**

Run: `npx vitest run src/styles`
Expected: FAIL, το `tokens.css` δεν υπάρχει.

- [ ] **Step 3: Εγκατάσταση, `tokens.css`, `app.css`, imports, απομόνωση**

Run: `npm i tailwindcss@4.3.5 @tailwindcss/vite@4.3.5 @fontsource-variable/commissioner @fontsource-variable/inter` και μετά έλεγξε ότι υπάρχει το ελληνικό subset: `ls node_modules/@fontsource-variable/commissioner/files | grep greek` (αναμένεται τουλάχιστον ένα αρχείο `*greek*.woff2`).

- [ ] **Step 4: Tests και build**

Run: `npx vitest run src/styles && npm run test:ci && npm run build`
Expected: 7 PASS, σουίτα πράσινη, build OK· το `dist/assets/*.css` περιέχει `--accent:#ff6b35` ή `--accent: #FF6B35` και **δεν** περιέχει το preflight του Tailwind (`grep -c "::file-selector-button" dist/assets/*.css` δίνει 0).

- [ ] **Step 5: Οι παλιές σελίδες έμειναν ίδιες**

Run: rebuild και up του frontend image (όπως στο Task 3, Step 7), μετά `npx playwright test --project=legacy-desktop --project=legacy-mobile`.
Expected: PASS χωρίς update. Αν αποτύχει, έχει μείνει global selector χωρίς `:where(...)` ή η specificity άλλαξε· διόρθωσέ το, μην ξαναγράψεις baseline.

- [ ] **Step 6: Commit**

```bash
git commit -m "feat(ui): add Tailwind v4 and v2 design tokens" -m "Load Tailwind theme and utilities without preflight, define the v2
palette, radii, shadows and self-hosted Commissioner/Inter fonts as CSS
variables, and scope a minimal base to [data-ui=\"v2\"]. Global legacy
selectors are wrapped in :where() so old pages render unchanged and
cannot leak into new components."
```

---

### Task 7: shadcn/ui με θέμα από τα tokens

Χρησιμοποίησε το skill `shadcn`.

**Files:**
- Create: `frontend/components.json`, `frontend/src/lib/utils.ts`, `frontend/src/components/ui/{button,card,input,label,badge,skeleton,separator,sheet}.tsx`
- Modify: `frontend/src/styles/app.css`, `frontend/package.json`
- Test: `frontend/src/components/ui/__tests__/button.test.tsx`

**Interfaces:**
- `components.json`: `tsx: true`, `rsc: false`, `tailwind.css: "src/styles/app.css"`, `cssVariables: true`, `iconLibrary: "lucide"`, aliases `@/components`, `@/components/ui`, `@/lib/utils`, `@/lib`, `@/hooks`. Primitives από Radix (η προεπιλογή του shadcn).
- Μετά το `init`, το `app.css` ξαναγράφεται με το χέρι, γιατί το shadcn προσθέτει `@import "tailwindcss"` (με preflight) και global `body`/`*` rules που θα άλλαζαν τις παλιές σελίδες. Μένουν: τα δύο imports χωρίς preflight, `@import "tw-animate-css"`, το scoped base του Task 6.
- Αντιστοίχιση θέματος (στο `[data-ui="v2"]`, όχι στο `:root`): `--background: var(--bg)`, `--foreground: var(--ink)`, `--card` και `--popover: var(--surface)`, `--card-foreground` και `--popover-foreground: var(--ink)`, `--primary: var(--ink)`, `--primary-foreground: #fff`, `--secondary: var(--surface)`, `--secondary-foreground: var(--ink)`, `--muted: var(--bg)`, `--muted-foreground: var(--ink-2)`, `--border` και `--input: color-mix(in srgb, var(--ink) 12%, transparent)`, `--ring: var(--ink)`, `--radius: 20px`. Το `--destructive` μένει όπως το βάζει το shadcn.
- **Σύγκρουση ονομάτων:** το spec ορίζει `--accent: #FF6B35`, ενώ το shadcn χρησιμοποιεί `--accent` για το απαλό φόντο του hover. Το `--accent` μένει του spec. Στο `@theme inline`: `--color-accent: var(--bg)` και `--color-accent-foreground: var(--ink)` (άρα το utility `bg-accent` των components του shadcn σημαίνει hover), και `--color-brand: var(--accent)`, `--color-brand-foreground: var(--ink)`. Γράψε αυτή την εξήγηση ως σχόλιο στο `app.css`.
- `Button` (`button.tsx`): base `rounded-full font-semibold`. Μεγέθη: `default` = `h-12 px-5` (όπως το `.b` του v2: 12px + 24px line-height + 12px), `sm` = `h-9 px-4`, `lg` = `h-14 px-7`, `icon` = `size-12`. Variants: `default` = `bg-primary text-primary-foreground` (το `.dark` του v2), `outline` = `border-[1.5px] border-ink bg-transparent` (το `.ghost`), `brand` = `bg-brand text-brand-foreground` (σκούρο κείμενο πάνω στο πορτοκαλί: το λευκό δίνει περίπου 2.9:1 και αποτυγχάνει στο WCAG AA), `ghost`, `link`, `destructive`.
- `Card`: `rounded-md bg-card` χωρίς border, με `shadow-hairline`.

- [ ] **Step 1: Γράψε το failing test**

```tsx
test('buttons are pills by default', () => {
  render(<Button>Σύνδεση</Button>);
  expect(screen.getByRole('button', { name: 'Σύνδεση' })).toHaveClass('rounded-full', 'h-12');
});

test('brand variant uses the v2 accent with dark text', () => {
  render(<Button variant="brand">Ξεκίνα</Button>);
  expect(screen.getByRole('button')).toHaveClass('bg-brand', 'text-brand-foreground');
});

test('asChild renders the child element', () => {
  render(<Button asChild><a href="/register">Εγγραφή</a></Button>);
  expect(screen.getByRole('link', { name: 'Εγγραφή' })).toHaveClass('rounded-full');
});
```

- [ ] **Step 2: Τρέξε το**

Run: `npx vitest run src/components/ui`
Expected: FAIL, το `@/components/ui/button` δεν υπάρχει.

- [ ] **Step 3: `npx shadcn@4.23.0 init` και `npx shadcn@4.23.0 add button card input label badge skeleton separator sheet`, μετά οι αλλαγές του Interfaces**

- [ ] **Step 4: Tests, build, typecheck, lint, snapshots**

Run: `npx vitest run src/components/ui && npm run test:ci && npm run build && npm run typecheck && npm run lint`, και τα legacy Playwright tests μετά από rebuild του image.
Expected: 3 PASS, όλα πράσινα, legacy snapshots ίδια.

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(ui): set up shadcn/ui themed with v2 tokens" -m "Add the base components the shells need, map the shadcn theme onto
the v2 variables inside [data-ui=\"v2\"], make buttons pills with a
brand variant in dark-on-orange for contrast, and keep --accent as the
v2 orange by pointing shadcn's hover colour at --bg."
```

---

### Task 8: Layout shells και σελίδα προεπισκόπησης

**Files:**
- Create: `frontend/src/layouts/Logo.tsx`, `frontend/src/layouts/PublicLayout.tsx`, `frontend/src/layouts/AppLayout.tsx`, `frontend/src/pages/dev/UiPreview.tsx`, `frontend/e2e/preview.spec.ts`
- Modify: `frontend/src/App.jsx`, `frontend/playwright.config.ts`
- Test: `frontend/src/layouts/__tests__/PublicLayout.test.tsx`, `frontend/src/layouts/__tests__/AppLayout.test.tsx`

**Interfaces:**
- `Logo(): JSX.Element`: `el.layout.brandFirst` + `<span class="bg-lime rounded-[6px] px-1.5">{el.layout.brandSecond}</span>`, `font-display font-extrabold text-[28px] tracking-[-1px]`, μέσα σε `Link` προς `/`.
- `PublicLayout({ children }: { children?: ReactNode })`: ρίζα `<div data-ui="v2">`· skip link προς `#main`· `<header>` με `Logo`, `<nav aria-label={el.layout.mainNav}>` με links `/talent`, `/jobs`, `/how-it-works`, και δεξιά `Button variant="outline" asChild` → `/login` (`el.layout.login`) και `Button asChild` → `/register` (`el.layout.signup`)· `<main id="main">{children ?? <Outlet />}</main>`. Κάτω από 768px τα links και τα buttons μπαίνουν σε `Sheet`, που ανοίγει από icon button με `aria-label={el.layout.openMenu}`.
- `type NavItem = { to: string; label: string; icon?: ReactNode }`. `AppLayout({ nav, children }: { nav: NavItem[]; children?: ReactNode })`: ρίζα `data-ui="v2"`· από 1024px και πάνω σταθερό sidebar 264px με `Logo` και `NavLink` ανά item (το ενεργό έχει `aria-current="page"` και `bg-ink text-white rounded-full`)· κάτω από 1024px top bar με `Logo` και menu button που ανοίγει `Sheet` με την ίδια λίστα· `<main id="main">`. Τα nav items ανά ρόλο έρχονται στη Φάση 4· εδώ το shell δεν έχει κανένα hardcoded item.
- Κανένα shell δεν μπαίνει ακόμα στα routes των παλιών σελίδων.
- `App.jsx`: `const devRoutes = import.meta.env.DEV ? [<Route key="dev-ui" path="/dev/ui" element={<Suspense fallback={null}><UiPreview /></Suspense>} />] : []`, όπου `UiPreview = lazy(() => import('./pages/dev/UiPreview'))` δηλώνεται **μέσα** στο ίδιο conditional, ώστε το Rolldown να πετάξει το chunk στο production build.
- `UiPreview`: όλα τα tokens ως δείγματα χρώματος με το όνομα του variable, ένας τίτλος `h1` σε `font-display` 800 με `em` σε `bg-brand rounded-lg rotate-[-2deg]`, όλα τα variants και μεγέθη του `Button`, `Card`, `Input` με `Label`, `Badge`, `Skeleton`, και τα δύο shells με ουδέτερο περιεχόμενο. Τα κείμενα της σελίδας είναι μόνο για developers και δεν μπαίνουν στο `el.ts`· γράφονται στα ελληνικά για να φαίνονται τα ελληνικά glyphs.
- Playwright: project `preview` με `baseURL: 'http://localhost:5174'`, viewports 1600×1000 και 375×812, και `webServer: { command: 'npm run dev -- --port 5174 --strictPort', url: 'http://localhost:5174/dev/ui', reuseExistingServer: true }`.

- [ ] **Step 1: Γράψε τα failing unit tests**

Το global mock του `react-router-dom` δεν έχει `Outlet` ούτε `NavLink`, οπότε τα δύο αρχεία ξεκινούν με `vi.unmock('react-router-dom')` και χρησιμοποιούν `MemoryRouter`.

```tsx
// PublicLayout.test.tsx
test('main navigation links to the public sections', () => {
  renderAt('/', <PublicLayout><p>περιεχόμενο</p></PublicLayout>);
  const nav = screen.getByRole('navigation', { name: el.layout.mainNav });
  expect(within(nav).getByRole('link', { name: el.layout.findTalent })).toHaveAttribute('href', '/talent');
  expect(within(nav).getByRole('link', { name: el.layout.findWork })).toHaveAttribute('href', '/jobs');
  expect(within(nav).getByRole('link', { name: el.layout.howItWorks })).toHaveAttribute('href', '/how-it-works');
});
test('login and signup are links styled as pill buttons', () => { /* hrefs /login, /register; class rounded-full */ });
test('skip link points at main content', () => { /* link el.layout.skipToContent → href '#main'; main has id 'main' and contains 'περιεχόμενο' */ });
test('the root opts into the v2 design system', () => { /* container.firstChild has data-ui="v2" */ });

// AppLayout.test.tsx
const nav = [{ to: '/a', label: 'Πρώτο' }, { to: '/b', label: 'Δεύτερο' }];
test('marks the current section', () => {
  renderAt('/b', <AppLayout nav={nav} />);
  expect(screen.getAllByRole('link', { name: 'Δεύτερο' })[0]).toHaveAttribute('aria-current', 'page');
  expect(screen.getAllByRole('link', { name: 'Πρώτο' })[0]).not.toHaveAttribute('aria-current');
});
test('menu button opens the navigation in a sheet', async () => {
  /* click button el.layout.openMenu → role dialog visible, contains link 'Πρώτο' */
});
test('renders no navigation items it was not given', () => { /* nav=[] → no links except the logo */ });
```

- [ ] **Step 2: Τρέξε τα**

Run: `npx vitest run src/layouts`
Expected: FAIL, τα modules δεν υπάρχουν.

- [ ] **Step 3: Υλοποίησε `Logo`, `PublicLayout`, `AppLayout`**

- [ ] **Step 4: Τρέξε τα ξανά**

Run: `npx vitest run src/layouts`
Expected: 7 PASS.

- [ ] **Step 5: Γράψε το `preview.spec.ts`**

```ts
test('v2 tokens and fonts apply inside the preview', async ({ page }) => {
  await page.goto('/dev/ui');
  const root = page.locator('[data-ui="v2"]').first();
  await expect(root).toHaveCSS('background-color', 'rgb(243, 240, 234)');
  await expect(page.locator('h1').first()).toHaveCSS('font-weight', '800');
  await expect(page.locator('h1').first()).toHaveCSS('font-family', /Commissioner/);
  await expect(page.getByRole('button').first()).toHaveCSS('border-radius', /9999px|999px/);
  expect(await page.evaluate(() => document.fonts.check('800 40px "Commissioner Variable"', 'Δουλειά'))).toBe(true);
  expect(await page.evaluate(() => document.fonts.check('400 16px "Inter Variable"', 'Ελληνικά'))).toBe(true);
});

test('legacy global styles do not leak into v2', async ({ page }) => {
  await page.goto('/dev/ui');
  await expect(page.locator('[data-ui="v2"] p').first()).not.toHaveCSS('font-family', /Poppins/);
  await expect(page.locator('body')).not.toHaveCSS('display', 'flex');
});

test('no horizontal scroll', async ({ page }) => {
  await page.goto('/dev/ui');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
```

- [ ] **Step 6: Γράψε τη `UiPreview` και το route, και τρέξε το preview project**

Run: `npx playwright test --project=preview-desktop --project=preview-mobile`
Expected: 6 PASS. Κοίτα το screenshot της `/dev/ui` σε 1600px δίπλα στο `design/v2-reference.png`: χρώματα, γραμματοσειρές, ακτίνες και buttons πρέπει να ταιριάζουν.

- [ ] **Step 7: Η σελίδα προεπισκόπησης δεν μπαίνει στο production (Review Focus 5)**

Run: `npm run build && grep -rl "dev/ui\|UiPreview" dist/ ; echo "exit=$?"`
Expected: κανένα αρχείο, `exit=1`.

- [ ] **Step 8: Commit**

```bash
git commit -m "feat(ui): add public and app layout shells with a dev preview" -m "PublicLayout follows the v2 header (logo, three sections, login and
signup pills, mobile sheet). AppLayout provides the sidebar and mobile
sheet the role dashboards will use in Phase 4. A dev-only /dev/ui page
shows tokens, type and components and is excluded from production
builds; Playwright checks tokens, Greek glyphs and legacy CSS isolation."
```

---

## Έλεγχος τέλους φάσης

Τρέχουν όλα από καθαρή εγκατάσταση, και τα αποτελέσματα μπαίνουν στην αναφορά προς τον χρήστη με την έξοδο των εντολών.

- [ ] `cd frontend && rm -rf node_modules dist coverage && npm ci`
- [ ] `npm run build` → OK, `dist/index.html`
- [ ] `npm run test:ci` → όλα πράσινα: 24 αρχικά αρχεία με 271 tests, συν τα νέα (config, store, client, tokens, button, 2 layouts)
- [ ] `npm run test:integration` → 4 files πράσινα
- [ ] `npm run typecheck` και `npm run lint` → exit 0
- [ ] Rebuild και up του frontend image, μετά `npx playwright test` → legacy (snapshots χωρίς update) και preview πράσινα· τα dashboards πράσινα ή skip με τον λόγο
- [ ] Χειροκίνητα στη :3010: login ως πελάτης, freelancer και admin, άνοιγμα κάθε dashboard και των βασικών ενεργειών του (λίστες, φόρμα project, ειδοποιήσεις, chat), χωρίς σφάλματα στο console. Τα credentials του admin τα δίνει ο χρήστης· δεν διαβάζονται από αποθηκευμένα αρχεία.
- [ ] `git log --oneline main..redesign` → 8 commits της φάσης, χωρίς AI attribution (`git log main..redesign | grep -i "co-authored\|claude"` κενό)
- [ ] Αναφορά της φάσης στη συνομιλία, με την έξοδο των παραπάνω εντολών και screenshot της `/dev/ui` δίπλα στο `v2-reference.png`. Το `docs/audit/2026-11-audit.md` δεν αλλάζει σε αυτή τη φάση.

## Τι μένει εκτός Φάσης 1 (σκόπιμα)

- Μεταφορά των services στο `api` client και χρήση του `ApiError` στις σελίδες: Φάση 4.
- Global preflight του Tailwind και αφαίρεση του παλιού CSS: Φάση 3 (δημόσιες σελίδες) και Φάση 4 (dashboards).
- Dark mode tokens: Φάση 7.
- Stage E2E στο Jenkins: Φάση 8, γιατί χρειάζεται ζωντανό stack.
- framer-motion: η έκδοση 12.x δέχεται ήδη React 19 (`peerDependencies: react ^18 || ^19`), άρα ο κίνδυνος του αρχικού πλάνου δεν ισχύει και δεν χρειάζεται αναβάθμιση.
