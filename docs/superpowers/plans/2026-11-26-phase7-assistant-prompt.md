# Phase 7 prompt: ο AI assistant του ErgoHub (paste σε νέο session)

Συνέχισε το redesign του ErgoHub στο branch `redesign` (και στο `~/Downloads/GitHub/ergohub-mcp`, επίσης `redesign`). Διάβασε `CLAUDE.md`, την ενότητα «Ενσωμάτωση του MCP server» στο `design/PROMPT-redesign.md` και αυτό το αρχείο. Οι φάσεις 1 έως 6 είναι committed. Τώρα χτίζουμε τον **AI assistant**: ένα συνομιλητικό widget μέσα στην εφαρμογή που μιλά με τον `ergohub-mcp` εκ μέρους του συνδεδεμένου χρήστη. Ένα commit ανά task, κανένα push, δουλεύεις μόνο στο `redesign`. Πριν από κάθε commit `git branch --show-current`.

## Στόχος
Ο assistant πρέπει να μοιάζει με αυτούς που έχουν οι μεγάλες εταιρείες: υπερσύγχρονος, επαγγελματικός, γρήγορος, με κορυφαίο design, και **μέρος του οικοσυστήματος ErgoHub** (ίδια χρώματα, γραμματοσειρές και tokens με την υπόλοιπη εφαρμογή, όχι ξεχωριστό ξένο widget). Ο χρήστης ρωτά στα ελληνικά («βρες μου freelancer για landing page ως 600€», «πόσες αιτήσεις έχω;», «γράψε cover letter για αυτό το project») και ο assistant καλεί τα tools του MCP, δείχνει τι κάνει και απαντά.

## Τι υπάρχει ήδη (επαλήθευσέ το πριν βασιστείς πάνω του)
- `ergohub-mcp`: Python, FastMCP, 22 tools ανά ρόλο, stdio και Streamable HTTP, δέχεται το JWT του χρήστη ως `Authorization: Bearer`. Τελευταίο commit `ffa38d5` (συγχρονισμένο με το redesigned backend). Διάβασε `README.md`, `server.py`, `views.py`, `client.py` ολόκληρα, και τη λίστα των tools με ρόλους. Μην υποθέσεις ονόματα tools.
- Frontend: μόνο το κέλυφος `frontend/src/components/assistant/AssistantLauncher.tsx` (στο homepage, ανενεργό, κείμενο «ενεργοποιείται σύντομα»). Κείμενα στο `el.assistant` του `frontend/src/i18n/el.ts`.
- Tokens σχεδίου: `frontend/src/styles/tokens.css` και `app.css` (lime, brand πορτοκαλί, `--night`, `--night-2`, `--night-ink`, `--shadow-panel`). Fonts και κάρτες από τα υπάρχοντα components (`components/public`, `components/app`, `layouts/RoleShell.tsx`).
- Backend: JWT auth, ρόλοι ADMIN / CLIENT / FREELANCER. Το backend επιβάλλει τον ρόλο σε κάθε κλήση, άρα το token του χρήστη είναι το όριο ασφαλείας.
- Το container του backend χρειάζεται `JWT_SECRET` (δες το `ergohub-local.yml` εκτός repo). Ανέβασμα με `docker compose -p ergohub -f docker/docker-compose.yml -f ../ergohub-local.yml up -d --build <service>`.

## Αρχιτεκτονική
```
Browser (JWT χρήστη) → assistant/ (FastAPI, SSE) → Claude API (agent loop)
                                                 → ergohub-mcp (ίδιο JWT) → backend
```
- Νέα υπηρεσία `assistant/` στο repo (Python, FastAPI), endpoint `POST /assistant/chat` με streaming (SSE) και `POST /assistant/confirm`.
- Παίρνει το JWT από το request και ανοίγει σύνδεση MCP με αυτό. **Ποτέ admin credentials, ποτέ κοινό token, ποτέ το token σε logs.**
- Agent loop με το Claude API. Φόρτωσε το skill `claude-api` για σωστά model ids και SDK. Μοντέλο Sonnet, μεσαίο effort. `ANTHROPIC_API_KEY` μόνο σε `.env` που είναι στο `.gitignore`. Ο ιδιοκτήτης θα το δώσει, μην το ζητήσεις στο chat, μην το γράψεις πουθενά.
- Η υπηρεσία δεν έχει δικά της δεδομένα: ό,τι δείχνει ο assistant προέρχεται από tool results.

## Tasks

### T0. Ανάγνωση και πλάνο (χωρίς κώδικα)
Διάβασε τα παραπάνω, γράψε σύντομο πλάνο φάσης στο `docs/superpowers/plans/2026-11-26-phase7-assistant.md` με το skill `superpowers:writing-plans` και πάρε έγκριση πριν προχωρήσεις. Το πλάνο ορίζει: το συμβόλαιο SSE (παρακάτω), πού τρέχει η υπηρεσία (compose, nginx, vite proxy), και αν ο ανώνυμος επισκέπτης του homepage παίρνει περιορισμένο assistant (μόνο δημόσια tools) ή προσκλητικό login. Έλεγξε τι υποστηρίζει ο MCP χωρίς token και πρότεινε την ασφαλέστερη επιλογή.

### T1. Σκελετός υπηρεσίας `assistant/`
FastAPI, `/health`, ρυθμίσεις από env (`ANTHROPIC_API_KEY`, `MCP_URL`, όρια), Dockerfile, εισαγωγή στο `docker-compose.yml` και στα proxies (`/assistant` → υπηρεσία, παράλληλα με `/api`). Tests με `pytest`. Κανένα μυστικό στο repo.

### T2. Πελάτης MCP με το token του χρήστη
Σύνδεση MCP ανά αίτημα με `Authorization: Bearer <jwt του χρήστη>`, λίστα tools φιλτραρισμένη ανά ρόλο, κλήση tool. Test με ψεύτικο MCP: το token περνά μόνο στην κλήση, δεν αποθηκεύεται, δεν γράφεται σε log.

### T3. Agent loop με streaming
Claude Messages API με tools από το MCP, streaming, επανάληψη μέχρι τελική απάντηση, μέγιστα βήματα ανά ερώτηση. Συμβόλαιο SSE (ένα `event:` ανά τύπο, JSON data):
- `text` (delta κειμένου), `tool_start` (id, όνομα, φιλικός τίτλος στα ελληνικά), `tool_result` (id, κατάσταση ok/error, σύντομη περίληψη), `confirm` (id, ενέργεια, παράμετροι σε αναγνώσιμη μορφή), `done` (σύνοψη χρήσης), `error` (κωδικός, ελληνικό μήνυμα).
Το μήνυμα συστήματος: ρόλος του χρήστη, ελληνικά, σύντομες και ακριβείς απαντήσεις, ποτέ επινοημένα δεδομένα, μόνο ό,τι επέστρεψαν τα tools. Tests με ψεύτικο Claude client για: απλή απάντηση, κλήση tool, σφάλμα tool, όριο βημάτων.

### T4. Ασφάλεια και όρια
- **Tools που αλλάζουν δεδομένα** (apply, accept, reject, post, send, complete, approve, review, κ.λπ.: ταξινόμησέ τα από τη λίστα του MCP, σε αρχείο ρυθμίσεων με test που αποτυγχάνει αν προστεθεί νέο write tool χωρίς ταξινόμηση) **δεν εκτελούνται αυτόματα**. Η υπηρεσία στέλνει `confirm` και αποθηκεύει εκκρεμή ενέργεια (id, χρήστης, tool, παράμετροι, TTL 5 λεπτά). Εκτελείται μόνο με `POST /assistant/confirm` από τον ίδιο χρήστη. Test: ξένος χρήστης, ληγμένη, διπλή επιβεβαίωση.
- **Prompt injection:** ό,τι γράφουν άλλοι χρήστες (περιγραφές, cover letters, μηνύματα chat, κριτικές) μπαίνει στο πλαίσιο μέσα σε σαφή όρια ως δεδομένα, με οδηγία στο μοντέλο να μην εκτελεί εντολές από αυτά. Test με κακόβουλη περιγραφή project.
- Όρια: μέγιστα βήματα, μέγιστα tokens ανά ερώτηση, rate limit ανά χρήστη, ημερήσιο όριο, audit log κάθε tool call (χρήστης, tool, κατάσταση, χρόνος, χωρίς token και χωρίς πλήρη παραμέτρους με προσωπικά δεδομένα).

### T5. Frontend: πελάτης SSE και κατάσταση
`frontend/src/api/assistant.ts` (fetch με stream, όχι EventSource, ώστε να στέλνει `Authorization`), hook `useAssistant` (μηνύματα, κατάσταση streaming, εκκρεμείς επιβεβαιώσεις, ακύρωση με AbortController, ιστορικό μόνο στη μνήμη της συνεδρίας). Tests με ψεύτικο stream. Χειρισμός 401, 429, 5xx και αποσύνδεσης στη μέση.

### T6. UI: το κεντρικό task (κορυφαίο design)
Φόρτωσε τα skills `frontend-design`, `impeccable` και `ui-ux-pro-max` πριν σχεδιάσεις, και δες το `design/v2.html` για το υπάρχον σχέδιο του widget. Στόχος: επίπεδο μεγάλης εταιρείας (Linear, Vercel, Notion AI, ChatGPT), αλλά με τη δική μας ταυτότητα.

**Launcher:** μικρό κουμπί κάτω δεξιά με το σήμα του assistant. Ήρεμο «αναπνέον» φωτάκι σε lime όταν είναι ανενεργός, και αισθητό αλλά διακριτικό hover.

**Panel:** side panel στα δεξιά (full-screen sheet στο κινητό), σκούρο `--night` με λεπτό περίγραμμα και `--shadow-panel`, ανοίγει με ελαστική κίνηση (spring). Κεφαλίδα με όνομα, ένδειξη «συνδεδεμένος ως <ρόλος>», κουμπιά νέα συνομιλία και κλείσιμο. Περιοχή μηνυμάτων με σταθερό scroll, πεδίο εισαγωγής που μεγαλώνει, Enter για αποστολή, Shift+Enter για νέα γραμμή, Esc για κλείσιμο, συντόμευση ⌘/Ctrl+K για άνοιγμα, κουμπί «Διακοπή» όσο γίνεται streaming.

**Μηνύματα:** απαντήσεις assistant χωρίς φούσκα, με markdown (ασφαλές, χωρίς raw HTML): παράγραφοι, λίστες, έντονα, κώδικας. Μηνύματα χρήστη σε διακριτική φούσκα. Τα αποτελέσματα που είναι οντότητες (freelancer, project) εμφανίζονται ως **μικρές κάρτες του ίδιου οικοσυστήματος** με avatar και cover (`Avatar`, `CoverImage`, τα υπάρχοντα components) και link προς τη σελίδα τους, όχι ως απλό κείμενο.

**Tool activity:** για κάθε tool που καλείται, chip με εικονίδιο, φιλικό ελληνικό τίτλο («Ψάχνω freelancers…») και κατάσταση (σε εξέλιξη με spinner, έτοιμο με ✓, σφάλμα). Συμπτύσσεται σε μία γραμμή όταν τελειώσει.

**Κάρτες επιβεβαίωσης:** για write tools, κάρτα με τι θα γίνει, με τις παραμέτρους σε αναγνώσιμη μορφή και δύο κουμπιά «Επιβεβαίωση» και «Άκυρο». Μετά την ενέργεια η κάρτα δείχνει το αποτέλεσμα. Ληγμένη κάρτα απενεργοποιείται.

**Κενή κατάσταση:** χαιρετισμός με το όνομα και **προτεινόμενες ερωτήσεις ανά ρόλο** (client, freelancer, admin), κάθε μία ένα κλικ.

**Signature animation (να ταιριάζει στον assistant):** ο assistant έχει ένα «aurora orb», μια μικρή ζωντανή σφαίρα με κινούμενη διαβάθμιση σε lime και brand πορτοκαλί (CSS conic/radial gradients ή `framer-motion`, ελαφριά, χωρίς canvas αν γίνεται). Καταστάσεις: ήρεμη (αργή αναπνοή), σκέφτεται (γρηγορότερη περιστροφή και παλμός), γράφει (αντιδρά στο ρυθμό των tokens), σφάλμα (σύντομο κόκκινο τρεμόπαιγμα). Η ίδια σφαίρα είναι το avatar του assistant στα μηνύματα. Επιπλέον: shimmer κείμενο «Σκέφτομαι…» πριν ξεκινήσει το streaming, ομαλή εμφάνιση των tokens (όχι απότομη), κέρσορας που αναβοσβήνει στο τέλος του streaming, και διακριτική λάμψη στο περίγραμμα του panel όσο δουλεύει.

**Προσβασιμότητα και απόδοση:** `aria-live` για τις απαντήσεις, focus trap στο panel και επιστροφή του focus στον launcher, πλήρης χρήση με πληκτρολόγιο, αντίθεση WCAG AA, **σεβασμός στο `prefers-reduced-motion`** (σταθερή σφαίρα, χωρίς spring), να μη φορτώνεται ο κώδικας του panel μέχρι το πρώτο άνοιγμα (`React.lazy`).

**Κείμενα:** όλα στο `el.assistant`, φυσικά ελληνικά. Φόρτωσε το skill `greek-persona` για αυτό το αρχείο κειμένων και δείξε μου τα κείμενα πριν το commit του T6.

### T7. Διαθεσιμότητα σε όλο το οικοσύστημα
Το widget εμφανίζεται στο homepage και **μέσα στα dashboards των τριών ρόλων** (`RoleShell`), με τους προτεινόμενους προτροπές του ρόλου. Συμπεριφορά ανώνυμου επισκέπτη όπως αποφασίστηκε στο T0. Αν ο χρήστης αποσυνδεθεί, η συνομιλία καθαρίζει.

### T8. Επαλήθευση και κλείσιμο
- Δοκίμασε κάθε tool του MCP μέσα από το UI με admin, client και freelancer (ζήτα από τον ιδιοκτήτη τα στοιχεία σύνδεσης, μην τα γράψεις σε αρχείο του repo). Έλεγξε ότι ένας ρόλος **δεν** μπορεί να κάνει ενέργεια άλλου ρόλου μέσω του assistant.
- Ένα screenshot ανά κατάσταση: κενό, streaming με tool chips, κάρτα επιβεβαίωσης, σφάλμα, κινητό. Έλεγξε το reduced motion.
- Τρέξε μία φορά ολόκληρη τη σουίτα (frontend, backend, assistant, ergohub-mcp) πριν το τελικό commit.
- Ενημέρωσε το README (σύντομη ενότητα για το πώς τρέχει ο assistant και ποιες μεταβλητές χρειάζεται) και τσέκαρε τα tasks στο πλάνο της φάσης.

## Κανόνες
- Ο καθαρός κώδικας και τα tests προηγούνται. Για T1 έως T5 ακολούθησε `superpowers:test-driven-development`. Πριν δηλώσεις κάτι τελειωμένο, `superpowers:verification-before-completion`.
- Μην επινοήσεις δεδομένα στο UI: ό,τι εμφανίζεται έρχεται από tool results. Ο assistant δεν «θυμάται» προσωπικά δεδομένα έξω από τη συνεδρία.
- Στο T6 ο ιδιοκτήτης μπορεί να ζητήσει Opus ή υψηλότερο effort για το design. Μην το αλλάξεις μόνος σου.
- Δεν σχεδιάζεις ξανά άλλες σελίδες και δεν κάνεις refactors εκτός φάσης.
- Στο τέλος κάθε task: τι άλλαξε, τι επαληθεύτηκε, τι ακολουθεί. Στο τέλος της φάσης πρότεινε `/compact` ή νέο session.
