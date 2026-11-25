# Φάση 3: δημόσιες σελίδες (landing, αναζήτηση, προφίλ freelancer)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (ή subagent-driven-development). Τα steps χρησιμοποιούν checkboxes.

**Goal:** Οι δημόσιες σελίδες του ErgoHub στο αισθητικό επίπεδο του `design/v2-reference.png` και πάνω από αυτό, με όλα τα δεδομένα από `/api/public/*`.

**Architecture:** Νέες σελίδες TypeScript μέσα στο `PublicLayout` (`data-ui="v2"`), με ένα λεπτό typed API layer και κοινά presentational components. Κάθε οθόνη έχει loading, empty και error state. Η παλιά `Home.jsx` αντικαθίσταται.

**Tech Stack:** React 19, Vite, Tailwind v4, shadcn/ui (tokens v2), react-router 7, axios, framer-motion (μικρές κινήσεις), Vitest + Testing Library, Playwright.

**Spec:** `design/PROMPT-redesign.md` (φάση 3), `design/v2.html`, `design/v2-reference.png`. Git όπως στο `CLAUDE.md`: branch `redesign`, χωρίς push, χωρίς AI attribution.

## Global Constraints

- Τίποτα επινοημένο: κάθε όνομα, εικόνα, τιμή, αστέρι και νούμερο έρχεται από το backend. Χωρίς δεδομένα → empty state, όχι placeholder.
- Όλα τα κείμενα στο `frontend/src/i18n/el.ts` (φυσικά ελληνικά, «;» και «»). Κώδικας, σχόλια, commits στα αγγλικά.
- Χρώματα/γραμματοσειρές μόνο από `styles/tokens.css` (Commissioner 800 τίτλοι, Inter κείμενο). Όχι μωβ gradients, glow, glassmorphism.
- Preflight του Tailwind μένει scoped στο `data-ui="v2"` (το παλιό CSS των dashboards ζει ως τη φάση 4).
- Responsive ως 375px, χωρίς οριζόντιο scroll. WCAG AA, ορατό focus, πλήρες πληκτρολόγιο, `prefers-reduced-motion` σεβαστό.
- Εικόνες μόνο από `/api/public/media/...`, με `alt` από δεδομένα, `loading="lazy"` και σταθερό aspect ratio (χωρίς layout shift).
- Tests: τρέχει μόνο το αρχείο που αγγίζεται· ολόκληρη η suite μία φορά πριν το τελευταίο commit.

## Οπτική πιστότητα (κριτήριο αποδοχής)

Η landing στα 1600px πρέπει να είναι ίδια με το `design/v2-reference.png` και μετά καλύτερη. Τα νούμερα παίρνονται από το `design/v2.html`, δεν εκτιμώνται με το μάτι:

- Nav: padding 26/64, gap 36, logo Commissioner 800 28px με lime «hub» (padding 0 6, radius 6), κουμπιά pill 12/20, «Σύνδεση» outline 1.5px, «Ξεκίνα δωρεάν» ink.
- Hero: grid 1.15fr/.85fr, gap 40, padding 40/64/56. H1 Commissioner 800, 104px/0.92, letter-spacing -4px· το «ανθρώπους» σε πορτοκαλί pill (padding 0 18, radius 24, rotate -2deg, λευκό κείμενο). Lead 20px/1.5, χρώμα `--ink-2`, max 560px.
- Search: λευκό pill, padding 8, max 640px, κουμπί ink «Αναζήτηση». Chips: λευκά pills 14px, gap 10.
- Κάρτες hero: πλάτος 330, padding 14, radius 22, shadow `--shadow-float`, εικόνα 200px radius 14· c1 rotate -4deg, c2 rotate 3deg με top 120px, σε stack ύψους 520px. Sticker lime, radius 18, rotate -3deg, Commissioner 600 17px.
- «Πρόσφατη δουλειά»: h2 Commissioner 800 44px/-1.5px, grid 4 στηλών gap 20, κάρτες radius 20 με εικόνα 180px, μετά avatar+όνομα, μετά chips (12px, φόντο `--bg`).
- Widget: ink, 380px, radius 22, fixed 40/40, lime dot, shadow `--shadow-panel`.

**Λεπτομέρειες που φαίνονται μόνο στην εικόνα (πρέπει να αναπαραχθούν):**

- Ο τίτλος σπάει σε 3 γραμμές: «Δουλειά από» / «[ανθρώπους] που» / «ξέρουν τι κάνουν.». Το πορτοκαλί pill είναι στραμμένο και το κατιόν του «ς» βγαίνει έξω από αυτό. Δεν κόβεται (`overflow` visible, `line-height .92`).
- Στις κάρτες του hero γέρνει ολόκληρη η κάρτα, και το κείμενο μαζί της. Η c2 ακουμπά και σκεπάζει το δεξί μέρος της c1. Ο τίτλος `title · city` είναι γκρι (`--ink-3`) κάτω από το όνομα (Inter 600), και η τιμή στα δεξιά είναι Commissioner 600 18px («40€/ώρα»).
- Avatars στρογγυλά 40px με λεπτό περίγραμμα· εικόνες με `object-fit: cover` και radius 14 μέσα στο λευκό πλαίσιο.
- Το sticker κάθεται κάτω από την c2, ελαφρώς αριστερότερα από το κέντρο του stack, με το «★» μέσα στο κείμενο.
- Τα στοιχεία nav είναι `--ink-2`, Inter 500· το «Δες όλα →» υπογραμμισμένο, στοιχισμένο στη βάση του h2.
- Οι κάρτες «Πρόσφατη δουλειά» έχουν εικόνα χωρίς πλαίσιο που φτάνει ως τις άκρες (radius 20 στο κάρτα), μετά avatar 40px + όνομα 600 + κατηγορία `--ink-3`, μετά chips.
- Το widget είναι `position: fixed` στο viewport και σκεπάζει σκόπιμα την 4η κάρτα στα 1600×1100.
- Βελτίωση στο ίδιο πνεύμα: στο reference η τιμή της c1 («35€/ώρα») κόβεται από την c2. Στην εφαρμογή κρατώ την ίδια σύνθεση αλλά μετακινώ την c1 ώστε να φαίνεται ολόκληρη.

Το reference είναι screenshot 1600×1100: το screenshot της σύγκρισης παίρνεται στο ίδιο viewport.

**«Ακόμα πιο ωραίο»** (πάνω από το reference, χωρίς να αλλάζει η σύνθεση): ζωντανή είσοδος του hero (stagger, μικρή παράλλαξη στις κάρτες με το ποντίκι), hover lift στις κάρτες με ήπια αύξηση της εικόνας, sticky header με διακριτική σκιά μετά το scroll, μικροαλληλεπιδράσεις στο search (focus ring σε lime), skeletons με το ίδιο σχήμα των καρτών, ομαλά responsive breakpoints και καθαρό dark mode. Όλα off με `prefers-reduced-motion`.

**Έλεγχος:** το T5 κλείνει μόνο όταν (1) τα computed styles των παραπάνω στοιχείων ταιριάζουν με τα νούμερα (Playwright `toHaveCSS`) και (2) το screenshot στα 1600px συγκρίνεται με το reference και το βλέπω μαζί σου πριν το commit. Η οπτική σύγκριση του T10 είναι δεύτερος έλεγχος, όχι ο μοναδικός.

## Αποφάσεις που θέλω να επιβεβαιώσεις

1. **Backend μικροπροσθήκες (T1).** (α) Το `FreelancerCardDTO` δεν έχει εικόνα δουλειάς, αλλά οι κάρτες του hero του v2 την έχουν· προσθέτω `coverImageUrl` (πιο πρόσφατο portfolio item). (β) Το «Βρες δουλειά» δεν έχει δημόσιο endpoint (`/api/project/available` θέλει login)· προσθέτω `GET /api/public/projects` με μόνο APPROVED projects και χωρίς στοιχεία πελάτη.
2. **Κολλημένο «★ 4.9 από 120 πελάτες».** Εμφανίζεται μόνο με `reviews > 0` και δείχνει τα πραγματικά `averageRating`/`reviews` του `/api/public/stats`. Αλλιώς κρύβεται.
3. **Widget «Ρώτα το ErgoHub».** Στη φάση 3 μπαίνει μόνο το οπτικό κέλυφος (ίδιο με το v2, ανοίγει/κλείνει) χωρίς απαντήσεις· το πραγματικό chat είναι η φάση του assistant. Εναλλακτικά το παραλείπω ως τότε.
4. **Login/Register (T9).** Δεν αναφέρονται ρητά στη φάση 3, αλλά είναι τα κουμπιά του header και θα έμεναν στο παλιό στυλ. Τα μεταφέρω στο v2 χωρίς αλλαγή συμπεριφοράς.

## Review Focus

- Backend κάτω ή αργό: κάθε σελίδα δείχνει error state με «Δοκίμασε ξανά», όχι λευκή οθόνη (test σε T3/T5).
- Freelancer χωρίς avatar/portfolio/κριτικές: αρχικά γραμμάτων αντί avatar, κρυμμένες ενότητες ή empty state (T4, T7).
- Άγνωστο `username` στο `/freelancers/:username` → σελίδα «δεν βρέθηκε» με σύνδεσμο στην αναζήτηση (T7).
- Χαρακτήρες στο `q` (`&`, `#`, ελληνικά, κενό) και μη έγκυρο `page` στο URL: σωστό encoding, fallback στη σελίδα 0 (T6).
- Πολύ μεγάλα ονόματα/τίτλοι/tags: truncate χωρίς να σπάει η κάρτα στα 375px (T4).

## Δομή αρχείων

| Αρχείο | Ευθύνη |
|---|---|
| `src/.../controller/PublicController.java`, `dto/PublicProjectDTO.java`, `dto/FreelancerCardDTO.java` | T1 |
| `frontend/src/api/public.ts`, `api/types.ts` | typed κλήσεις και τύποι DTO |
| `frontend/src/hooks/useAsync.ts` | loading/error/data/retry, ακύρωση στο unmount |
| `frontend/src/components/public/*.tsx` | `FreelancerCard`, `WorkCard`, `Sticker`, `Avatar`, `StateBlock` (loading/empty/error), `Stars`, `Pagination` |
| `frontend/src/pages/public/{Landing,Talent,FreelancerProfile,Jobs,HowItWorks}.tsx` | σελίδες |
| `frontend/src/components/assistant/AssistantLauncher.tsx` | κέλυφος widget |
| `frontend/src/i18n/el.ts` | κείμενα |
| `frontend/src/App.jsx` | routes (`/`, `/talent`, `/freelancers/:username`, `/jobs`, `/how-it-works`) |

## Tasks

- [ ] **T1 Backend: `coverImageUrl` και δημόσια projects**
  - Files: `FreelancerCardDTO.java`, `PublicDirectoryService`/mapper, `PublicController.java`, νέο `PublicProjectDTO`, test στο υπάρχον test class των public endpoints, `scripts/audit/live_audit.py`.
  - Interfaces: `FreelancerCardDTO(..., String coverImageUrl)` (null αν δεν υπάρχει portfolio)· `GET /api/public/projects?page&size` → `PageDTO<PublicProjectDTO>`, `PublicProjectDTO(Integer id, String title, String description, Double budget, LocalDate deadline, Instant createdAt)`, μόνο `ProjectStatus.APPROVED`, χωρίς `clientUsername`.
  - [ ] Failing tests: `publicFreelancerCardHasCoverImageOfNewestPortfolioItem`, `publicFreelancerCardCoverIsNullWithoutPortfolio`, `publicProjectsListsOnlyApprovedAndHidesClient` (assert ότι το JSON δεν περιέχει `clientUsername`), `publicProjectsRejectsInvalidSize` (400 `VALIDATION_FAILED`).
  - [ ] Run: `./mvnw test -Dtest=PublicApiTest` (το όνομα της κλάσης επιβεβαιώνεται στο repo) → FAIL, μετά υλοποίηση → PASS.
  - [ ] Επέκταση live audit με 2 checks, `python scripts/audit/live_audit.py` → όλα OK.
  - [ ] Commit: `feat(public): add cover image to freelancer cards and a public projects list`.
  - Το `ergohub-mcp` δεν επηρεάζεται (δεν καλεί `/api/public`).

- [ ] **T2 Κείμενα (`el.ts`)**
  - Ενότητες `landing`, `talent`, `profile`, `jobs`, `howItWorks`, `states` (loading/empty/error), `assistant`. Test `i18n/__tests__/el.test.ts`: κανένα κενό string, κανένα `?` ή `"` λατινικό σε ελληνικό κείμενο, κάθε κλειδί που χρησιμοποιεί κώδικας υπάρχει.
  - Φορτώνω `greek-persona` μόνο εδώ. Δείχνω το αρχείο πριν το commit.
  - [ ] Commit: `feat(i18n): add public pages copy`.

- [ ] **T3 API layer και `useAsync`**
  - Files: `api/types.ts`, `api/public.ts`, `hooks/useAsync.ts` + tests (`vi.mock` axios client).
  - Interfaces: `getFreelancers(params: {q?, category?, city?, page?, size?}): Promise<Page<FreelancerCard>>`, `getFreelancer(username): Promise<FreelancerDetail>`, `getRecentPortfolio(size): Promise<PortfolioItem[]>`, `getCategories()`, `getPublicStats()`, `getPublicProjects(page,size)`, `mediaUrl(path)`. `useAsync<T>(fn, deps): {data, error, loading, retry}`.
  - [ ] Tests: `getFreelancers encodes q with & # and greek`, `useAsync ignores a response that arrives after unmount`, `useAsync retry refetches`, `404 maps to error.status 404`.
  - [ ] Commit: `feat(frontend): add typed public API client and useAsync hook`.

- [ ] **T4 Κοινά components**
  - `FreelancerCard` (λοξή κάρτα: εικόνα δουλειάς, avatar, όνομα, `title · city`, `€/ώρα` μόνο αν υπάρχει), `WorkCard`, `Sticker`, `Avatar` (αρχικά αν δεν υπάρχει εικόνα), `Stars`, `StateBlock`, `Pagination`.
  - [ ] Tests: avatar fallback, κρυμμένη τιμή χωρίς `hourlyRate`, truncate class σε μακρύ όνομα, `StateBlock` error καλεί `onRetry`, αναφορά `aria-label` στα αστέρια («4,5 στα 5»).
  - [ ] Σελίδα `/dev/ui`: προσθήκη των νέων components για οπτικό έλεγχο (μόνο dev).
  - [ ] Commit: `feat(ui): add public freelancer and work cards`.

- [ ] **T5 Landing (`/`)**
  - Hero από `getFreelancers({size:2})` (2 λοξές κάρτες), sticker από `getPublicStats`, chips κατηγοριών από `getCategories` (σύνδεσμος `/talent?category=slug`), φόρμα αναζήτησης → `/talent?q=`, «Πρόσφατη δουλειά» από `getRecentPortfolio(4)` με «Δες όλα →» στο `/talent`, `AssistantLauncher`. Skeletons ανά ενότητα· αν δεν υπάρχουν freelancers, ο hero δείχνει CTA «Γίνε ο πρώτος» αντί για κάρτες.
  - Κίνηση: staggered fade/translate στην είσοδο των καρτών, hover lift· off με reduced-motion.
  - [ ] Tests (`Landing.test.tsx`): hero render με mocked data, sticker κρυμμένο με `reviews=0`, submit αναζήτησης πηγαίνει στο `/talent?q=react%20developer`, error state ανά ενότητα με retry.
  - [ ] Αφαίρεση `pages/Home.jsx`, `styles/homePage.css`, `pages/__tests__/Home.test.jsx` και ενημέρωση `App.jsx`· `navigation.integration.test.jsx` ενημερώνεται.
  - [ ] Commit: `feat(landing): rebuild home page on public API data`.

- [ ] **T6 Αναζήτηση ταλέντου (`/talent`)**
  - Φίλτρα `q`, `category`, `city` συγχρονισμένα με το URL (`useSearchParams`), debounce 300 ms στο κείμενο, αποτελέσματα σε grid με `FreelancerCard`, `Pagination`, αριθμός αποτελεσμάτων, κουμπί «Καθαρισμός φίλτρων».
  - [ ] Tests: φίλτρα από URL, μη έγκυρο `page=abc` → σελίδα 0, empty state με πρόταση καθαρισμού, αλλαγή φίλτρου επαναφέρει page 0, κενό `q` δεν στέλνεται.
  - [ ] Commit: `feat(talent): add freelancer search with URL-synced filters`.

- [ ] **T7 Προφίλ (`/freelancers/:username`)**
  - Header (avatar, όνομα, title, city, τιμή, μέσος όρος κριτικών), bio, skills, **portfolio gallery first** (grid, lightbox με πληκτρολόγιο/Esc), κριτικές (`authorName`, αστέρια, σχόλιο, ημερομηνία Europe/Athens), sticky CTA: guest → `/login`, CLIENT → ενεργό μόνο όταν υπάρχει flow επικοινωνίας (αλλιώς δεν εμφανίζεται· δεν επινοείται). Ενότητες χωρίς δεδομένα εμφανίζουν empty state.
  - [ ] Tests: 404 → σελίδα «δεν βρέθηκε», προφίλ χωρίς portfolio/κριτικές, lightbox ανοίγει/κλείνει με Esc και επιστρέφει focus, `document.title` με το όνομα.
  - [ ] Commit: `feat(profile): add public freelancer profile with portfolio and reviews`.

- [ ] **T8 `/jobs` και `/how-it-works`**
  - `/jobs`: λίστα από `getPublicProjects` (τίτλος, περιγραφή truncate, budget, deadline), CTA «Συνδέσου για αίτηση». `/how-it-works`: στατικά βήματα ανά ρόλο (διαδικασία, όχι δεδομένα).
  - [ ] Tests: empty state χωρίς projects, budget null δεν δείχνει «null€», σωστή μορφή ημερομηνίας.
  - [ ] Commit: `feat(public): add jobs list and how it works pages`.

- [ ] **T9 Login και Register στο v2**
  - Ίδια λογική (`services/auth.jsx`, redirects ανά ρόλο), νέο UI με shadcn `Input/Label/Button`, validation από `el.ts`, κωδικοί σφαλμάτων μέσω `i18n/errors.ts`. Τα υπάρχοντα `Login.test.jsx`/`Register.test.jsx` συνεχίζουν να περνούν (προσαρμογή μόνο selectors).
  - [ ] Commit: `feat(auth): restyle login and register with v2 components`.

- [ ] **T10 Πολιτούρα, E2E και οπτική σύγκριση**
  - Responsive 375/768/1440, dark mode tokens, focus rings, έλεγχος αντίθεσης (skill `accessibility-review`), `vercel-web-design-guidelines` pass.
  - Playwright (`e2e/public.spec.ts`): seed μέσω API (freelancers, έγκριση admin, portfolio, ένα COMPLETED project με review), μετά: landing → αναζήτηση → προφίλ → login redirect· 375px χωρίς οριζόντιο scroll· axe σάρωση χωρίς violations σε κάθε δημόσια σελίδα.
  - Οπτική σύγκριση landing 1600px με `design/v2-reference.png`: το layout (θέσεις, μεγέθη τίτλου, ακτίνες) συγκρίνεται με `toHaveScreenshot` και maskάρισμα των εικόνων και κειμένων-δεδομένων, γιατί το reference έχει placeholder περιεχόμενο. Ένα screenshot ανά σελίδα στο report.
  - Ολόκληρη η suite (`npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`, `./mvnw test`) μία φορά. Tick της λίστας εδώ, σημείωση στο `docs/audit/2026-11-audit.md`.
  - [ ] Commit: `test(e2e): cover public pages and compare landing with v2 reference`.

## Κίνδυνοι

- Η οπτική ταύτιση με το reference εξαρτάται από πραγματικές φωτογραφίες στο seed· χωρίς αυτές οι κάρτες δείχνουν αρχικά/empty. Το seed του E2E ανεβάζει δικές του εικόνες.
- Το `hourlyRate` και το `city` μπορεί να λείπουν (nullable)· οι κάρτες πρέπει να είναι σωστές χωρίς αυτά.
- Αφαίρεση `Home.jsx` αγγίζει integration tests πλοήγησης.

## Εκτίμηση

~5–7 ώρες εργασίας με Claude Code, δυσκολία **μέση**: το μεγάλο μέρος είναι UI με καθαρό contract, ο κίνδυνος βρίσκεται στην οπτική πιστότητα και στα edge states.
