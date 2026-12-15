# Voice mode για τον βοηθό του ErgoHub: πλάνο

13-12-2026 · βάση `a510cf3` · branch `feature/voice-mode` σε worktree `../Freelance-voice`

## Πλαίσιο

Θέλεις προαιρετική φωνητική λειτουργία στον βοηθό. Μιλάς ελληνικά και ο βοηθός απαντά όπως σήμερα. Η απάντηση φαίνεται στην οθόνη και ακούγεται με τη φωνή Stefanos. Το ElevenLabs κάνει μόνο δύο δουλειές: φωνή σε κείμενο (STT) και κείμενο σε φωνή (TTS).

Ροή: φωνή → μεταγραφή → ίδιο `send(text)` → ίδιος βοηθός → ίδιο RAG / `search_knowledge` / ergohub-mcp → ίδιες citations, δικαιώματα και επιβεβαιώσεις → κείμενο → TTS μόνο για την έξοδο.

Μένουν όπως είναι:
- ο βοηθός, ο έλεγχος ταυτότητας και ρόλων και ο scope guard·
- το RAG και τα εργαλεία του ergohub-mcp·
- οι κάρτες επιβεβαίωσης, το audit και οι citations.

Γιατί `a510cf3`: είναι το `origin/redesign`, δηλαδή ό,τι τρέχει στο :3020. Το `49825da` είναι τοπικό, χωρίς push, και το working tree του `Freelance` έχει αλλαγές άλλης session (tracing, diagnostics), που δεν πρέπει να περάσουν στο branch.

Αυτή η έκδοση περιέχει τις τελικές αποφάσεις σου της 13-12. GO υπάρχει μόνο για το P0a. Κάθε άλλη φάση θέλει δικό της GO. Μέχρι εδώ δεν έγινε καμία εγγραφή σε repository, καμία εγκατάσταση και καμία κλήση στο ElevenLabs.

**Καμία λύση του πλάνου δεν απαιτεί αλλαγή στο RAG, στο MCP ή στον βασικό pipeline του βοηθού.** Δεν αλλάζουν τα εξής:
- BGE-M3, `DEFAULT_K`, chunking, corpus, labels, retrieval και prompts του RAG·
- MCP tool schemas και orchestration του βοηθού·
- λογική επιβεβαίωσης, δικαιώματα ρόλων και λογική citations.

Αν χρειαστεί αλλαγή σε κάτι από αυτά, σταματώ και τη φέρνω ως ξεχωριστή απόφαση.

## Τι άλλαξε από την προηγούμενη έκδοση

1. **Μία φωνή: ο Stefanos.** Φεύγουν οι υποψήφιες φωνές, η εφεδρική φωνή, το Voice Design, ο γύρος επιλογής φωνής και τα IDs από τρίτη πηγή. Το voice ID δεν γράφεται σε κανένα αρχείο του repository, ούτε σε αυτό το πλάνο.
2. **Προϋπολογισμός σε credits** του Starter, με ταβάνι ανά φάση και κανόνες στάσης (§5α).
3. **Το offline μένει εκτός πεδίου.** Η φωνή δεν κατεβαίνει ούτε εξάγεται, δεν μπαίνει κανένα τοπικό μοντέλο και δεν κρατιέται cache ήχου.
4. **Απομονωμένα stacks για τα P2, P5 και P7.** Το :3020 και το :3010 δεν τα αγγίζουμε καθόλου: ούτε βάση, ούτε socket, ούτε requests. Φεύγουν το `pg_dump`/restore του :3020 και το socat προς τον assistant του.
5. **Καμία αλλαγή σε MCP ή σε ρυθμίσεις.** Φεύγει η πρόταση για `disabledMcpServers`.
6. **Διορθώσεις:**
   - ο φάκελος είναι `kubernetes/`, όχι `k8s/`·
   - γράφονται τα πραγματικά paths των nginx·
   - το `ConfirmCard.tsx` μένει αμετάβλητο·
   - το P7 παίρνει τις ερωτήσεις από το dev split.
7. **Το P0 χωρίζεται σε δύο:** P0a (setup χωρίς commit, έχει GO) και P0b (baseline test και πρώτα commits, θέλει GO).
8. **Εκτέλεση σε νέες sessions.** Η υλοποίηση δεν γίνεται στη session του πλάνου. Κάθε φάση τρέχει σε νέες sessions, με κανόνες παράδοσης και ενότητα «Κατάσταση» (παρακάτω).

## Αποφάσεις

| # | Απόφαση | Τι ισχύει |
|---|---|---|
| Δ1 | Βάση | `a510cf3`, worktree `../Freelance-voice`, branch `feature/voice-mode`. Δεν περνά τίποτα από το working tree του `Freelance` |
| Δ2 | Προϋπολογισμός | Λογαριασμός Starter με ~30.000 credits. Για τα P1–P7 το ταβάνι είναι 15.000 και ο στόχος κάτω από 12.000. Μένουν τουλάχιστον 15.000 για live tests και demo. Το υπόλοιπο δεν πέφτει ποτέ κάτω από 10.000. Χωρίς usage-based overage και χωρίς αυτόματη αγορά credits |
| Δ3 | Κλειδί και voice ID | Ξεχωριστό restricted key μόνο για αυτό το feature, με δικαιώματα TTS, STT, Voices read, Models read και User read, και όριο 15.000 credits. Το κλειδί και το `ELEVENLABS_VOICE_ID=<το ID που έδωσες>` μένουν στο `~/.config/ergohub-voice/env` (chmod 600). Το κλειδί το γράφεις εσύ. Το ID ισχύει μόνο όπως το έδωσες εσύ από τον λογαριασμό σου στο ElevenLabs και δεν παίρνεται από τρίτη πηγή. Κανένα από τα δύο δεν μπαίνει σε Git, diff, frontend, Docker image, logs ή screenshots |
| Δ4 | ElevenLabs MCP | Δεν εγκαθίσταται, δεν αλλάζει το global config του Claude Code και δεν μπαίνει MCP εξάρτηση στο project. Χρησιμοποιούνται μόνο scripts με το επίσημο REST API, σε εγκεκριμένη χρεώσιμη φάση. Ένα dev-only MCP είναι ξεχωριστή απόφαση (#7) |
| Δ5 | Επιβεβαίωση ενεργειών | Μόνο με το κουμπί της κάρτας. Η φωνή δεν καλεί ποτέ το confirm, και ένα «ναι» στο μικρόφωνο δεν εκτελεί τίποτα |
| Δ6 | Αποστολή μεταγραφής | Η καθαρή μεταγραφή στέλνεται αμέσως. Η αμφίβολη πάει στο πεδίο κειμένου για έλεγχο. Η ρύθμιση «Πάντα έλεγχος πριν την αποστολή» είναι κλειστή εξ ορισμού |
| Δ7 | Barge-in | Μόνο χειροκίνητο: πατάς το μικρόφωνο ενώ μιλά ο βοηθός |
| Δ8 | Συνεχής συνομιλία | Κλειστή: το μικρόφωνο δεν ανοίγει μόνο του μετά την απάντηση |
| Δ9 | Ποιοι βλέπουν τη φωνή | Μόνο χρήστες της allowlist. Ποτέ επισκέπτες |
| Δ10 | Φωνή | Μόνο ο Stefanos. Καμία άλλη φωνή δεν δοκιμάζεται ούτε προτείνεται. Δεν γίνεται Voice Design ούτε cloning, και δεν χρησιμοποιείται φωνή υπαρκτού προσώπου. Συγκρίνονται μόνο μοντέλα και ρυθμίσεις TTS |
| Δ11 | Offline | Εκτός πεδίου. Αν τελειώσουν τα credits ή αποτύχει το ElevenLabs, το ErgoHub συνεχίζει μόνο με κείμενο |
| Δ12 | Τοπικές δοκιμές | Απομονωμένα stacks με δικό τους δίκτυο, βάση και θύρες (§15). Το :3020 και το :3010 μένουν ανέγγιχτα |
| Δ13 | Merge | Μόνο αφού ισχύουν όλα: πέρασαν τα tests και οι έλεγχοι ασφάλειας, φωνής, προσβασιμότητας και budget, εγκρίθηκε το mockup και έγινε live validation. Θέλει ξεχωριστό GO για το merge, για το build/deploy και για το push. Πριν από το merge ελέγχω το status και το log του `redesign` και σε ρωτώ, γιατί το working tree το μοιράζονται κι άλλες sessions |

## Κανόνες για κάθε session

Η υλοποίηση γίνεται σε νέες sessions, ώστε το context να μη γεμίζει και να μη χάνονται λεπτομέρειες στο auto-compact.

1. **Πού ανοίγει η session.** Στον φάκελο `Freelance`, όπως ως τώρα, για να φορτώνουν το CLAUDE.md, το memory και οι ρυθμίσεις. Η δουλειά γίνεται στο `/home/papadooo/Downloads/GitHub/Freelance-voice` με απόλυτα paths, γιατί το `cd` δεν κρατιέται από εντολή σε εντολή έξω από τον φάκελο της session.
2. **Πού ζει η κατάσταση.** Στα αρχεία, όχι στη συνομιλία: στην ενότητα «Κατάσταση» και στο checklist αυτού του πλάνου.
   - Ως το βήμα 4 του P0a, πηγή είναι το αρχείο του plan mode: `/home/papadooo/.claude/plans/pasted-content-id-71fb-peppy-stardust-of-472208c0-7dfb-42e6-b926-73926bd13bc8.md`.
   - Μετά, πηγή είναι μόνο το αντίγραφο στο worktree. Το `/tmp` και το αρχείο του plan mode μένουν ως αντίγραφα της έκδοσης που εγκρίθηκε.
3. **Μία session, ένα κομμάτι.** Κάθε session κάνει ένα κομμάτι από τον πίνακα «Σημεία παράδοσης». Δεν ξεκινά το επόμενο αν το context έχει ήδη βαρύνει.
4. **Πότε δίνω prompt για νέα session:**
   - σε κάθε στάση για GO·
   - στο τέλος κάθε κομματιού·
   - νωρίτερα, στο πρώτο ασφαλές σημείο, όταν το context βαραίνει: έγινε ήδη ένα auto-compact ή μαζεύτηκαν πολλά μεγάλα outputs (builds, πλήρη suites, μεγάλα diffs). Δεν βλέπω ακριβές ποσοστό του context, γι' αυτό σταματώ νωρίς αντί να φτάσω στο auto-compact·
   - όποτε μου το ζητήσεις.

   Ασφαλές σημείο σημαίνει ότι τίποτα δεν τρέχει στο παρασκήνιο, τίποτα δεν έμεινε μισογραμμένο και τα tests του κομματιού περνούν ή η αποτυχία τους είναι γραμμένη στην «Κατάσταση».
5. **Πριν από το prompt** ενημερώνω την «Κατάσταση» και το checklist, ώστε το prompt να μένει σύντομο.
6. **Το prompt:**
   - αυτόνομο, στα ελληνικά, σε code block·
   - με ένα συγκεκριμένο επόμενο βήμα και το GO που ισχύει. Όταν το επικολλάς σε νέα session, δίνεις αυτό το GO· αν δεν το θέλεις, αλλάζεις τη γραμμή του·
   - χωρίς κενά για συμπλήρωση: πριν το στείλω, ψάχνω για `[`, `<`, «γράψε» και «π.χ.»·
   - χωρίς voice ID, κλειδιά ή tokens.
7. **Οικονομία context:**
   - τα logs πάνε σε αρχεία· στο context μπαίνουν μόνο `tail`, μετρήσεις και γραμμές σφαλμάτων·
   - Grep πριν από Read, και Read με offset/limit·
   - δεν ξαναδιαβάζω αρχείο που μόλις άλλαξα·
   - ένα screenshot ανά οθόνη.

**Σημεία παράδοσης**

| Φάση | Κομμάτια (ένα ανά session, όπου χρειάζεται) |
|---|---|
| P0a | ένα: setup, baseline και αναφορά |
| P0b | ένα: T1 και τα τρία commits |
| P1 | α) δωρεάν έλεγχος και πίνακας κόστους → GO · β) Γύρος A και τυφλή βαθμολόγηση · γ) πρόσθετοι γύροι, αν χρειαστούν, και STT smoke |
| P2 | α) properties, config και budget με tests · β) client με tests · γ) controller και ITs · δ) ελαφρύ stack και live smoke → GO |
| P3 | α) έρευνα και ανάλυση · β) mockup → έγκριση |
| P4 | α) flag, slots, ESLint, T1 πράσινο · β) renderer, segmenter, gate, machine · γ) ουρά ήχου, speaker, συγκατάθεση · δ) πραγματικό TTS μέσω :8099 → GO |
| P5 | α) capture, worklet και `scribeClient` με tests · β) πλήρες stack → GO · γ) δική σου δοκιμή → GO |
| P6 | α) orb και καταστάσεις · β) προσβασιμότητα και screenshots |
| P7 | α) ντετερμινιστικοί έλεγχοι · β) live L0a–L2 → GO · γ) αναφορά |
| P8 | ένα ανά GO: merge, build/deploy, push |
| P9 | α) README → GO · β) εργαλείο και δείγμα διαγράμματος → έγκριση · γ) manual και PDF → GO · δ) δοκιμή από καθαρό clone → GO · ε) commit, merge, push (ξεχωριστά GO) |

## Κατάσταση

Την ενημερώνει κάθε session πριν δώσει prompt. Η επόμενη ξεκινά από εδώ.

- **Τελευταία ενημέρωση:** 15-12-2026, 23:05: το μέρος 2 του P6 έγινε commit με έγκριση του owner, χωρίς push. Μένει η δοκιμή του owner. Το πλήρες stack τρέχει από τις 11:31. Οι ώρες σε αυτή την ενότητα είναι ώρα Ελλάδας.
- **Έγινε (P4δ, 14-12, 10:20–10:50):** πραγματικό TTS από το UI μέσω του ελαφριού stack στο :8099. Καμία αλλαγή σε κώδικα του repo· άλλαξαν μόνο αυτή η ενότητα και το checklist.
  - Μέρος 1, dry-run, credits 0. Stack με τις εντολές του P2δ (Flyway 33, χωρίς το env file), ψεύτικος server SSE στο 127.0.0.1:8092 με τέσσερις σταθερές απαντήσεις στο scratchpad, και Vite στο :5174 με ανοιχτό flag. Σε πραγματικό Chromium με τον `voice-smoke` πέρασαν 15/15 έλεγχοι: συγκατάθεση και «Όχι τώρα» (μόνο ακρόαση), διακοπή χωρίς νέο request και με όλο το κείμενο ορατό, σύντομη απάντηση, λίστα, πίνακας, κάρτα και η απάντηση μετά την επιβεβαίωση, «Μόνο κείμενο» (κλείνει τη μπάρα, το focus γυρίζει στο κουμπί του μικροφώνου), καμία δεύτερη ερώτηση συγκατάθεσης. Ο browser μίλησε μόνο με το `127.0.0.1:5174`, χωρίς σφάλματα στην κονσόλα.
  - Απαντήσεις για τον ήχο: 1 σύντομη (80 χαρακτήρες προς εκφώνηση), 2 λίστα με 18:45 και 1.320 € (298), 3 πίνακας (141 μαζί με την ειδοποίηση), 4 κάρτα `create_project` (233) και η απάντηση μετά την επιβεβαίωση (23). Σύνολο 775 χαρακτήρες, μετρημένοι με τον πραγματικό renderer.
  - Μέρος 2, με GO του owner στις 10:39: το backend ξαναφτιάχτηκε με το env file και κλειστό dry-run. Στο log: κανένα WARN για κλειδί που λείπει, 0 ERROR, 0 εμφανίσεις του κλειδιού ή του voice ID.
  - Μέτρηση (10:40–10:41, 16 requests, όλα `code=OK`):
    - TTFB στον browser p50 211 ms· 15 από τα 16 μεταξύ 177 και 499 ms. Το πρώτο request της μέρας έκανε 2,2 s (ttfbMs 634 στο log του backend). Πιθανή αιτία: η πρώτη ανάγνωση του `/v1/user/subscription`, που κρατιέται 5 λεπτά, μαζί με νέα σύνδεση TLS. Είναι στον backend, έξω από το `voice/`, και δεν διορθώθηκε.
    - Κενό ανάμεσα σε δύο προτάσεις: από −5 έως +8 ms, δηλαδή η επόμενη πρόταση ήταν πάντα έτοιμη.
    - Διάρκεια: 71 ms ανά χαρακτήρα συνολικά, απέναντι στην εκτίμηση των 65 ms. Λόγος 0,87–1,1 στις απλές προτάσεις, 1,64 στις προτάσεις της κάρτας με αριθμούς («Προϋπολογισμός: 600 €. Προθεσμία: 20 Ιανουαρίου.»). Η εκτίμηση χρησιμοποιείται μόνο ώσπου να έρθει όλος ο ήχος της πρότασης (≤0,7 s), οπότε δεν χρειάστηκε διόρθωση.
    - Κρυμμένο κείμενο όταν τελειώνει ο ήχος: 0 σε κάθε απάντηση. Η τελευταία λέξη φάνηκε 0,3–0,9 s πριν τελειώσει ο ήχος.
    - Πρώτος ήχος μετά την αποστολή: 1,2–1,4 s, και 3,1 s στο πρώτο request της μέρας.
    - Από τη «Διακοπή» ώσπου να σωπάσει: 37 ms (όριο 150).
  - Ακρόαση του owner (10:42–10:46): απαντήσεις 1–4 από το UI, 16 requests, 775 χαρακτήρες, όλα OK, ttfbMs στο backend p50 184 (166–463). Σχόλιο του owner: «τέλεια προφορά, ελληνικά, και διαβάζει σωστά το context με βάση τα δεδομένα».
  - Κόστος: 155 credits η μέτρηση και 155 η ακρόαση, 310 συνολικά (εκτίμηση 775 με 0,5 ανά χαρακτήρα). Δύο γραμμές στο ledger (`P4d-measure`, `P4d-listen`). Το P4 έκλεισε με 690 κάτω από το ταβάνι των 1.000.
  - Teardown στις 10:48: containers, volume `ergohub-voice-pg`, δίκτυο `ergohub-voice` και ο κατάλογος `$VS` σβήστηκαν. Vite και :8092 σταμάτησαν. Τα 86 containers του host (μαζί με τα 6 του :3020) έχουν ίδια IDs, StartedAt, FinishedAt και restarts με πριν. Δίκτυα και volumes επίσης ίδια. Το :3020 ήταν ήδη σταματημένο από την προηγούμενη νύχτα, πριν από την επανεκκίνηση του host στις 09:31, και δεν ξεκίνησε.
  - Επειδή δεν άλλαξε κώδικας, δεν έτρεξαν suite, lint, typecheck και build. Ισχύουν τα νούμερα του P4γ.
- **Έγινε (P4γ, 14-12, 10:15):** ουρά ήχου, speaker, ήχοι, συγχρονισμός ανά πρόταση, συγκατάθεση και «μόνο ακρόαση». Όλα με ψεύτικο `/speech` και ψεύτικο AudioContext. Καμία κλήση στο ElevenLabs, κανένα stack, credits 0. Commits: `99a78e1` (ήχος και speaker), `242bf9c` (συγχρονισμός), `413a606` (συγκατάθεση, μπάρα, controller), και `3a3f0b6` με τα ονόματα για το README.
  - Νέα αρχεία, όλα στο `frontend/src/voice/`: `api/voiceApi.ts`, `tts/audioQueue.ts`, `tts/answerSpeaker.ts`, `earcons.ts`, `sync/textMap.ts`, `sync/textReveal.ts`, `prefs.ts`, `controller/voiceEngine.ts`, `controller/useVoiceController.ts`, `ui/` (`VoiceButton`, `VoiceConsent`, `VoiceBar`, `VoiceStatus`) και τα fakes των tests στο `testing/`. Από τα υπάρχοντα άλλαξαν μόνο τα `VoiceLayer.tsx`, `voice.css` και `strings.ts`. Τα `AssistantPanel.tsx`, `MessageList.tsx` και το T1 έμειναν όπως ήταν.
  - Tests: 161 νέα σε 11 αρχεία. Το `VoiceLayer.test.tsx` (27) στήνει το πραγματικό `AssistantPanel` με ψεύτικο ήχο και δίκτυο. Καλύπτει τη διακοπή σε ≤150 ms και τις αποδείξεις T2, T7 και T8, για όσα υπάρχουν ως εδώ.
  - Επαλήθευση πριν από το commit: `vitest run` 120 αρχεία, 1.234 tests, όλα πέρασαν· `lint` και `typecheck` καθαρά. Build με κλειστό flag: 26 αρχεία, `index-BhJOlc67.css` με το sha256 της baseline, κανένα ίχνος φωνής. Με ανοιχτό flag το chunk του `VoiceLayer` είναι 31,8 kB JS (13,1 kB gzip) και 3,3 kB CSS.
  - Guard πριν από το commit: 7 PASS.
  - Έλεγχος σε πραγματικό Chromium, με όλες τις κλήσεις ψεύτικες: συγκατάθεση, ομιλία, διακοπή, κάρτα, σφάλμα και κινητό μοιάζουν με το εγκεκριμένο mockup, χωρίς τη στήλη του orb, που έρχεται στο P6. Εκεί φάνηκαν δύο λάθη που το jsdom δεν δείχνει, και διορθώθηκαν:
    - το `currentcolor` δεν δουλεύει μέσα σε `color-mix` στο `::highlight`, και η λέξη που ερχόταν ήταν σχεδόν μαύρη· τώρα παίρνει το `--night-ink`·
    - οι κουκκίδες της λίστας, το πλαίσιο του πίνακα και το φόντο του κώδικα φαίνονταν πριν από τις λέξεις τους, γιατί το highlight αλλάζει μόνο το χρώμα του κειμένου. Ό,τι βρίσκεται ολόκληρο μετά την τελευταία λέξη που φαίνεται κρύβεται με `opacity: 0` από δικό μας stylesheet (`adoptedStyleSheets`), χωρίς αλλαγή στο DOM.
  - Όσα δεν όριζε το πλάνο γράφτηκαν στα §7, §8 και §10.
  - Δεν έχουν δοκιμαστεί ακόμη: πραγματικός ήχος (P4δ), Safari και Firefox, πραγματικό κινητό (P5).
- **Έγινε (P4β, 14-12, 00:36):** renderer, segmenter, gate και machine, με TDD. Μόνο καθαρή λογική στο `frontend/src/voice/`, χωρίς ήχο, μικρόφωνο, δίκτυο ή UI. Καμία κλήση στο ElevenLabs, credits 0. Commit `fa9ef51` feat(voice): add speech renderer, segmenter, gate and state machine.
  - Αρχεία: `strings.ts` (οι σταθερές φράσεις που λέγονται), `speech/lexicon.ts`, `speech/segment.ts`, `speech/render.ts`, `speech/cardSpeech.ts`, `stt/transcriptGate.ts`, `controller/voiceMachine.ts`, το καθένα με το `*.test.ts` του. Κανένα υπάρχον αρχείο δεν άλλαξε.
  - Tests: 194 νέα σε 6 αρχεία. Τα property tests έχουν δικό τους seeded RNG, γιατί το fast-check δεν υπάρχει στο project: σειρά, διαστήματα και σταθερότητα του prefix στον renderer (300 seeds), invariants της machine σε τυχαίες ακολουθίες events.
  - Επαλήθευση πριν από το commit: `vitest run` 109 αρχεία, 1.073 tests, όλα πέρασαν· `lint` και `typecheck` καθαρά. Build με κλειστό flag: 26 αρχεία, `index-BhJOlc67.css` με το sha256 της baseline, κανένα ίχνος φωνής. Διαφέρουν μόνο τα `AssistantPanel-*.js`, `index-*.js` και `index.html`, όπως στο P4α.
  - Αποκλίσεις από το §10, που γράφτηκαν και εκεί:
    - Το `cardSpeech` παίρνει μία κάρτα (`UseAssistant['pending'][number]`). Το `pending` είναι πίνακας από κάρτες, άρα το `NonNullable<…>` του contract δεν ταίριαζε.
    - Ό,τι δεν λέγεται ανάμεσα σε δύο segments πάει στο επόμενο. Το `to` κάθε segment είναι το τέλος του τελευταίου χαρακτήρα που λέγεται. Με τον αρχικό κανόνα («μαζί με το segment που το περιέχει») το property test έδειξε ότι ένα διάστημα που είχε ήδη βγει άλλαζε όσο ερχόταν η απάντηση: ένα μισό «1.» λίστας στο τέλος του prefix μετακινούσε το `to`.
    - Με `final: false` ο renderer κρατά πίσω το τελευταίο segment, που μπορεί να μην έχει τελειώσει, και σταματά σε fence που δεν έχει κλείσει.
    - Εκτός από URLs και paths, δεν λέγονται ούτε τα emails και τα σκέτα domains (`.gr`, `.com` κ.ά.).
    - Exports που δεν ορίζει το §10: `segmentRanges`, `isIdentifier`, `gateNotice`, `spokenTime` και `applyLexicon`, και το API της machine (`voiceReducer`, `VOICE_OFF`, `handlesEscape`, `suggestTextOnly`).
  - Κανονικοποίηση για το TTS, μόνο στο κείμενο που λέγεται: «ErgoHub» → «Έργο Χαμπ»· οι ώρες λέγονται σε 12ωρη μορφή με το μέρος της ημέρας, και το άρθρο πριν από το «μία» γίνεται «τη/στη» («ξεκινά στις 13:00» → «ξεκινά στη μία το μεσημέρι»).
  - Guard πριν από το commit: 7 PASS.
- **Έγινε (αποφάσεις, 13-12, 23:50):** μόνο docs, χωρίς κώδικα. Καμία κλήση στο ElevenLabs, credits 0.
  - **Συγχρονισμός κειμένου και φωνής: (β) ανά πρόταση.** Γράφτηκε στο §8 («Κείμενο και φωνή μαζί»), στο §10 (`SpokenSegment` με `[from, to)` στο κείμενο του μηνύματος, και ο κανόνας «Αντιστοίχιση με την οθόνη»), στο §13 (property test της αντιστοίχισης) και στο §15 (ο συγχρονισμός μπαίνει μαζί με την ουρά ήχου και τον speaker). Ο backend και το `/speech` του P2 δεν αλλάζουν.
  - Πριν από την απόφαση έλεγξα τα docs του ElevenLabs, χωρίς κλήση (`stream-with-timestamps`, `convert-with-timestamps`, `models`, `capabilities/text-to-speech`, `pricing/api`). Το `/stream/with-timestamps` δέχεται `pcm_24000` και `previous_request_ids`, και δίνει JSON με ήχο σε base64 και χρόνους ανά χαρακτήρα, όχι ανά λέξη. Χρέωση για τα timestamps δεν αναφέρεται. Δεν επιβεβαιώνεται όμως ότι το `eleven_v4_turbo` δουλεύει με timestamps, ούτε ότι υπάρχει το header `request-id`. Γι' αυτό το (α) δεν προτάθηκε.
  - **Αλλαγή στο contract του §10:** τα `segments` του `renderSpeech` γίνονται `SpokenSegment[]` αντί για `string[]`, γιατί ο συγχρονισμός ανά πρόταση χρειάζεται να ξέρει ποιο κομμάτι της οθόνης αντιστοιχεί σε κάθε πρόταση που λέγεται.
  - **Ήχοι: εγκρίθηκαν και οι 5 κανόνες**, γραμμένοι στο §8 («Πότε παίζουν») και στο §15.
  - **Απόφαση του owner (13-12):** commit μόνο ό,τι ανήκει στο `feature/voice-mode`. Η uncommitted δουλειά άλλων sessions στο `Freelance`, στο ergohub-mcp και στο `Freelance-rag` μένει ανέγγιχτη, ώστε να μη χαλάσει τίποτα και το τελικό merge να μείνει καθαρό.
  - **Ανοιχτή απόφαση του owner (security review, 13-12):** τα STT tokens δεν έχουν ημερήσιο όριο ανά χρήστη. Το `trySttToken` ελέγχει μόνο ότι μένει χώρος στους χαρακτήρες της μέρας και χρεώνει 0 χαρακτήρες. Τα περιορίζουν μόνο τα 6 ανά λεπτό, το απόθεμα των 10.000 και το ταβάνι του κλειδιού· κάθε token κρατά 36 credits. Αυτό ακολουθεί το §5α, άρα δεν άλλαξε κώδικας. Ημερήσιο όριο μπαίνει μόνο με GO.
- **Έγινε (P4α, GO 13-12):** με TDD. Καμία κλήση στο ElevenLabs, κανένα stack, credits 0.
  - Flag: το `VITE_VOICE_ENABLED` γίνεται `__VOICE_ENABLED__` με `define` στο `vite.config.ts` και διαβάζεται μόνο από το `voice/flag.ts` (`VOICE_ENABLED`, `loadVoiceLayer`).
  - Slots: δύο άδεια στοιχεία στο `AssistantPanel`, `data-voice-slot="bar"` ανάμεσα στα μηνύματα και στο composer και `data-voice-slot="mic"` πριν από το κουμπί αποστολής. Μπαίνουν μόνο για συνδεδεμένο χρήστη, εκτός λίστας συνομιλιών. Το `VoiceLayer` φορτώνεται lazy και παίρνει την παγωμένη view (`messages`, `status`, `pending`, `send`, `stop`, χωρίς `confirm`), το `ComposerHandle`, το `registerEscape` και τα slots. Το Escape ρωτά πρώτα τη φωνή· το panel κλείνει μόνο αν εκείνη απαντήσει false.
  - Κανόνας ESLint: στο `src/voice/**` απαγορεύεται κάθε runtime import ή re-export του `api/assistant` και του `hooks/useAssistant`· το `import type` επιτρέπεται.
  - Tests: `AssistantPanel.voiceOn.test.tsx` (5) και `voice/importBoundary.test.ts`, που τρέχει τον κανόνα μέσα από το ESLint API. Το T1 πέρασε χωρίς αλλαγή στα snapshots.
  - Με κλειστό flag: 26 αρχεία, όσα και η baseline. Το CSS έχει το ίδιο sha256 με το `tools/voice-baseline/a510cf3-dist.sha256` (`index-BhJOlc67.css`, `e3bf1ff…`). Αλλάζουν μόνο τα `AssistantPanel-*.js` και `index-*.js`, γιατί άλλαξε ο κώδικας του panel. Κανένα αρχείο και κανένα περιεχόμενο με `voice`, `earcon`, `elevenlabs`, `speech-to-text` ή `getUserMedia`.
  - Με ανοιχτό flag (build στο scratchpad): 28 αρχεία, με `VoiceLayer-*.js` και `VoiceLayer-*.css`· το κύριο CSS μένει ίδιο, κανένα secret.
  - Πριν από το commit: `vitest run` 103 αρχεία, 879 tests, όλα πέρασαν· `lint` και `typecheck` καθαρά.
  - Αποκλίσεις από το πλάνο, και οι τρεις για να μη μείνει ίχνος με κλειστό flag:
    - Το `display: contents` των slots είναι στο `voice/voice.css`, που φορτώνεται μόνο με το chunk. Το Tailwind σαρώνει και σχόλια και tests, και η λέξη `contents` σε αρχείο `.ts(x)` πρόσθετε την κλάση `.contents` στο κύριο CSS. Το Tailwind δεν σαρώνει αρχεία CSS. Η λέξη αυτή δεν μπαίνει σε κανένα `.ts(x)`.
    - Το dynamic import είναι στο `voice/flag.ts`, πίσω από το ίδιο το literal (`loadVoiceLayer`). Γραμμένο στο `AssistantPanel`, το rolldown έβγαζε άδειο chunk `VoiceLayer-*.js`, γιατί σχεδιάζει τα chunks πριν διπλώσει τη σταθερά από άλλο module.
    - Το `VoiceLayerProps` του §10 πήρε `slots`. Τα hooks των slots στο `AssistantPanel` τρέχουν πάντα, για να μην αλλάζει η σειρά των hooks.
  - Με ανοιχτό flag, πριν φορτώσει το chunk, το άδειο slot του μικροφώνου μπορεί για μια στιγμή να πάρει το κενό του flex. Δεν αφορά το κλειστό flag.
  - Οι ήχοι δεν μπήκαν, όπως ορίστηκε.
- **Έγινε (ήχοι, 13-12):** ο owner διάλεξε το «Ξύλο» για τους ήχους έναρξης και τέλους (23:05). Η σελίδα με τον ήχο, τις τιμές του και τον κώδικα αναφοράς είναι το `docs/superpowers/reports/2026-12-13-voice-earcons.html`, με εικόνα `2026-12-13-voice-earcons.png`. Οι τιμές είναι στο §8 («Ήχοι έναρξης και τέλους, δόνηση») και η δουλειά στο §15 (P4, P5, P7).
  - Οι ήχοι φτιάχνονται μέσα στον browser με Web Audio. Δεν υπάρχει αρχείο ήχου, άδεια χρήσης ή κόστος.
  - Δεν πήραμε έτοιμη βιβλιοθήκη ήχων: η sound library της Google επιτρέπεται μόνο για Actions on Google.
  - Credits 0.
  - **Πότε παίζουν οι ήχοι: απόφαση του owner (13-12, 23:50), εγκρίθηκαν και οι 5 κανόνες** (§8, «Πότε παίζουν»):
    - ο ήχος έναρξης παίζει όταν ανοίξει πραγματικά το μικρόφωνο, μετά την άδεια·
    - ήχος προς το STT φεύγει μόνο αφού τελειώσει ο ήχος έναρξης, σε ≈0,3 s·
    - ο ήχος τέλους παίζει όταν κλείσει η φωνή·
    - κανένας ήχος σε σφάλμα ή όσο μιλά ο βοηθός, και κανένας ήχος έναρξης στο «μόνο ακρόαση»·
    - με κλειστό ηχείο μένει μόνο η δόνηση.
- **Έγινε (P3β, GO 13-12):** mockup της φωνής στο `docs/superpowers/reports/2026-12-13-voice-mockup.html` (αυτόνομο, με ενσωματωμένες γραμματοσειρές) και 9 εικόνες `2026-12-13-voice-mockup-<hero|film|desk|mobile|states|mic|consent|errors|reduced>.png`, από το Playwright του `frontend/node_modules` με `window.mock.seek(t)`. Χωρίς stack, χωρίς κλήση στο ElevenLabs, χωρίς αλλαγή στο `frontend/`. Credits 0.
  - **Απόφαση του owner (13-12):** εγκρίθηκε η κατεύθυνση Ζ «Αρθρώνει». Οι κανόνες της είναι στο §7 και στο §8. Η θέση είναι η VoiceBar· η κεντρική σκηνή του mockup έμεινε μόνο για σύγκριση.
  - Η Ε «Χρώμα με τη φωνή» απορρίφθηκε και βγήκε ολόκληρη από το mockup. Με δυνατή φωνή γύριζε γρηγορότερα (≈1,15 s τη στροφή) απ' ό,τι στη σκέψη (1,8 s), άρα οι δύο καταστάσεις μπερδεύονταν. Στη Ζ η περιστροφή μένει σταθερή και την ομιλία τη δείχνει μόνο το σχήμα.
  - Όπου το mockup έδειχνε την Ε, δείχνει πλέον τη Ζ: hero, film, κεντρική σκηνή, γραμμή «assistant speaking» στις καταστάσεις, οι δύο ροές του μικροφώνου, καρέ της μειωμένης κίνησης. Το hero ξαναστήθηκε για μία κατεύθυνση, σε όλο το πλάτος. Ξαναβγήκαν τα PNG hero, film, desk, states, mic και reduced· τα mobile, consent και errors δεν άλλαξαν.
  - **Δύο στοιχεία παρουσίασης, όχι κανόνες του §8, περιμένουν απόφαση του owner:**
    1. Στο hero το chat ακολουθεί τη γραμμή που ακούγεται· αλλάζει μόνο το `scrollTop` της λίστας. Στην εφαρμογή το κείμενο θα είναι όλο στο DOM, κρυμμένο με highlight, άρα χωρίς αυτό η λίστα θα κυλούσε στο τέλος του κρυμμένου κειμένου και θα έμενε κενό πάνω από τη VoiceBar. Αν εγκριθεί, μπαίνει στο §8 πριν από το P4β.
    2. Τα καρέ του film κρατούν μόνο τις γραμμές που ειπώθηκαν, έως 3. Αφορά μόνο το mockup.
- **Έγινε (P3α, GO 13-12):** έρευνα για το UI της φωνής, στο `docs/superpowers/reports/2026-12-13-voice-ui-research.md`.
  - Είδα ChatGPT Voice, Gemini Live, Claude, Copilot (Mico), ElevenLabs UI, WhatsApp/Telegram, Siri, και οδηγίες των web.dev, W3C (SC 1.4.2, 2.5.8, 4.1.3), Microsoft και Meta. Οι πηγές είναι στην αναφορά. Για τα περισσότερα προϊόντα πηγή είναι ο τύπος, όχι επίσημα specs.
  - Κύριο εύρημα: η φωνή φεύγει από τη χωριστή οθόνη και μπαίνει στη συνομιλία (ChatGPT, Νοέμβριος 2025), άρα η VoiceBar ως flex sibling του §7 στέκει. Τα Δ5–Δ8 δεν αλλάζουν· η έρευνα τα στηρίζει (π.χ. η Google πρόσθεσε mute στο Gemini Live για τις κατά λάθος διακοπές).
  - Βρέθηκε στον κώδικα: το `AuroraOrb` του header έχει blur glow και περιστρέφεται συνεχώς. Σε voice mode θα ήταν δεύτερο κινούμενο στοιχείο δίπλα στον δίσκο.
  - **Αποφάσεις του owner (13-12), γραμμένες στο §7 και στο §8:** όχι πορτοκαλί στο σφάλμα· πρόταση «Μόνο κείμενο» μετά από δύο συνεχόμενες αποτυχίες STT· γραμμή «Η επιβεβαίωση γίνεται μόνο με το κουμπί» κάτω από την κάρτα σε voice mode· ακίνητο `AuroraOrb` όσο είναι ανοιχτό το voice mode (αντιστράφηκε στο P3β, βλ. «Header» στο §7). Η θέση του δίσκου κρίνεται στο mockup (κρίθηκε στο P3β: orb στη VoiceBar).
  - **Νέα αιτήματα του owner (13-12):**
    - Η στιγμή που μιλά ο βοηθός να είναι η κορυφαία του UI: μοναδική, δυναμική, σε επίπεδο βραβευμένου designer (§8, «assistant speaking»). Σχεδιάζεται στο P3β.
    - Σε voice mode, το κείμενο της απάντησης να προχωρά λέξη λέξη μαζί με τη φωνή, όπως στο ChatGPT (§8, «Κείμενο και φωνή μαζί»).
    - Γενικά, και χωρίς φωνή, το κείμενο να γράφεται κομμάτι κομμάτι σε πραγματικό χρόνο, όχι «Σκέφτομαι» και μετά όλο μαζί.
  - **Τι δείχνει ο κώδικας για τη ροή του κειμένου (μόνο ανάγνωση, 13-12):** όλη η διαδρομή είναι φτιαγμένη για ροή. Το `cli_pool.py` τρέχει το CLI με `--include-partial-messages`, το `cli_agent.py` στέλνει κάθε `text_delta` ως SSE `text`, το `main.py` βάζει `X-Accel-Buffering: no`, και το `useAssistant.ts` προσθέτει κάθε delta στο μήνυμα. Άρα το «όλο μαζί» έρχεται από κάτι που δεν φαίνεται στον κώδικα: buffering στο proxy μπροστά από το `/assistant` του :3020, στη γέφυρα προς το claude-cli του host, ή το ότι ο περισσότερος χρόνος πάει σε κλήσεις εργαλείων και το κείμενο έρχεται γρήγορα στο τέλος. Θέλει μέτρηση με χρόνο ανά SSE event. Δεν μετρήθηκε, γιατί το P3α δεν αγγίζει το :3020.
  - Κανένα stack, καμία κλήση στο ElevenLabs, καμία αλλαγή στο frontend. Credits 0.
- **Έγινε (P2δ, GO 13-12):** το ελαφρύ stack στο 127.0.0.1:8099 με τις εντολές του «P2δ: εντολές του stack», και teardown.
  - **Βήμα 1 (dry-run, χωρίς env file):**
    - Υποδομή: jar OK. Ο backend ξεκίνησε σε 9,3 s με το αναμενόμενο WARN «key or voice ID is missing». Flyway 33.
    - Χρήστης: εγγραφή 201, έγκριση με SQL, login με JWT.
    - `/config`: χωρίς token 401. Με token δίνει μόνο `enabled`, `stt.*`, `tts.*` και `limits.dailyCharsLeft`· ελέγχθηκαν όλα τα paths, χωρίς κλειδί, ID ή μοντέλα.
    - `/stt-token`: πεδία `expiresAt`, `query`, `token`, `url`, με token `dry-run-…`.
    - `/speech`: 200 με `pcm_s16le_24000`, request id και `X-Voice-Dry-Run`. Mail 0.
  - **Barge-in σε πραγματικό Tomcat:** η αρχική εντολή με curl έδωσε `curl=0` και δεν έλεγξε τίποτα.
    - Αιτία: το dry-run γράφει αμέσως τα 240 KB των 5 s, γιατί τα 5 s είναι χρόνος ήχου και όχι ρολογιού. Επιπλέον, το `docker-proxy` κρατά κι αυτό δεδομένα σε buffer.
    - Με GO του owner, τη θέση της πήρε το `tools/voice-eval/barge_in.py`: μικρό receive buffer, σύνδεση απευθείας στο IP του container, ανάγνωση 4 KB, αναμονή 1 s, κλείσιμο με RST.
    - Αποτέλεσμα: 200 και πρώτη ανάγνωση 2.896 bytes. Καμία νέα γραμμή `code=OK`, άρα η αντιγραφή σταμάτησε. ERROR/Exception 0, και το `jcmd Thread.print` δεν δείχνει κανένα thread στον `VoiceController`.
    - Ελέγχθηκε μόνο ο δρόμος του dry-run. Η διακοπή στο `copy()` με πραγματικό ήχο μένει ελεγμένη μόνο με MockMvc.
  - **Βήμα 2 (live, GO με πίνακα κόστους: E ≈ 43, C = 100, B0 = 39.205):** ο backend ξαναστήθηκε με το env file read-only και το dry-run κλειστό. Κανένα WARN για κλειδί. Τα logs δεν περιέχουν ούτε κλειδί ούτε ID· η σύγκριση έγινε χωρίς εκτύπωση.
    - `/config`: `enabled:true`, `dailyCharsLeft` 2.000.
    - **STT token:** 200 με `no-store` και τα ίδια πεδία με το dry-run. Το token είναι string 34 χαρακτήρων, όχι `dry-run-`. Άρα το ElevenLabs απαντά με πεδίο `token` και το σχήμα του P2β επαληθεύτηκε.
      - `url`: `wss://api.elevenlabs.io/v1/speech-to-text/realtime`.
      - `query`: αντικείμενο με `audio_format`, `commit_strategy`, `include_timestamps`, `keyterms`, `language_code`, `model_id`, `vad_silence_threshold_secs`.
      - Δεν άνοιξε WebSocket.
    - **TTS:** η πρόταση «Καλησπέρα από το Έργο Χαμπ. Η συνάντησή σας είναι στις επτά παρά τέταρτο το απόγευμα.» (85 χαρακτήρες).
      - Απάντηση 200 με `pcm_s16le_24000`, request id από το ElevenLabs, `X-Accel-Buffering: no` και `no-store`. 264.960 bytes, δηλαδή 5,52 s ήχου.
      - Χρόνοι: στο log του backend TTFB 839 ms και stream 650 ms· στο curl TTFB 0,86 s και σύνολο 1,5 s. Είναι ένα δείγμα με νέα σύνδεση TLS (P1γ: p50 ≈ 300 ms), άρα το TTFB μετριέται ξανά στο P4δ.
      - Ήχος: `~/Documents/ergohub-voice-eval/p2d-smoke.wav`. Η ακρόαση από τον owner εκκρεμεί.
    - **Χρέωση:** 17 credits (795 → 812), δηλαδή 85 × 0,2. Το token δεν χρέωσε. Είναι γραμμένη στο ledger.
    - **Καθυστέρηση του `/v1/user/subscription`:** GET ανά 30 s. Η κλήση έγινε 18:58:41–43, και η χρέωση φάνηκε στις 19:00:08, όχι στις 18:59:34, άρα μετά από 51–87 s. Ως τις 19:06 δεν ήρθε δεύτερη αλλαγή.
    - Το `balance-settle-window` (PT15M) μένει: καλύπτει την καθυστέρηση με μεγάλο περιθώριο, και η υπερμέτρηση είναι η ασφαλής πλευρά. Μικρότερη τιμή μπαίνει μόνο με GO.
  - **Teardown:** μόνο τα `ergohub-voice-*` (3 containers, volume, network) και ο `$VS`. Έγινε πριν τελειώσει η μέτρηση, που μιλά απευθείας με το ElevenLabs· ο owner ρώτησε γιατί έφυγε το :8099. Το ξαναστήνουν οι εντολές του βήματος 1, σε περίπου ένα λεπτό.
  - **Guard:** 7 PASS (28 αλλαγμένα αρχεία και `frontend/dist`). Το πλήρες suite δεν ξανάτρεξε, γιατί από το `cc364fe` (1714/1714) δεν άλλαξε κώδικας Java.
  - **Commits (13-12, χωρίς push, GO του owner):** `cc9762e` chore(voice) για το `barge_in.py`, και το `docs(plans)` που φέρνει αυτή την ενημέρωση.
- **P2γ και commits:** `VoiceController` με τα ITs του, και λύση στα δύο ανοιχτά του budget. Commits του P2β και του P2γ (13-12, χωρίς push): `45c1db4` feat(voice) για την επιστροφή και το settle window, `02217f7` feat(voice) για τον client, `cc364fe` feat(voice) για τον controller, και το docs(plans) commit που φέρνει αυτή την ενημέρωση. Ο budget μπήκε πρώτος, γιατί το `VoiceConfigTest` του client χρειάζεται το `balanceSettleWindow`. Κάθε ενδιάμεσο commit περνά τα tests του `voice` (35 και 71) και το τελικό το πλήρες suite (1714/1714, 3:15). Τα commits του P2α (13-12, χωρίς push): `4f1ef29` feat(voice), `a5d2685` chore(voice) για το `tools/voice-eval/`, `3accc53` docs(plans).
- **Έγινε (P2γ, GO 13-12):** με TDD. Καμία κλήση στο ElevenLabs· τα tests μιλούν μόνο με τοπικό stub (`ElevenLabsStub`, JDK `HttpServer` στο 127.0.0.1).
  - **`VoiceController`** (`/api/voice`, κάτω από το ίδιο flag με το `VoiceConfig`). Κάθε άρνηση είναι problem detail με `code` από τον πίνακα του §10. Οι έλεγχοι τρέχουν από τον φθηνότερο: allowlist → διαθεσιμότητα → έλεγχος του request → limiter → budget → ElevenLabs.
    - `GET /config`: `{"enabled":false}` για όποιον δεν είναι στο allowlist, όταν λείπει κλειδί ή ID, και μετά από `voice_not_found`. Αλλιώς ρυθμίσεις STT και TTS και `dailyCharsLeft`. Δεν δείχνει voice ID, κλειδί ή μοντέλα.
    - `POST /stt-token`: token μίας χρήσης, `expiresAt` = τώρα + 15 λεπτά, URL του WebSocket από το `base-url` (https → wss) και το query του Scribe (`pcm_16000`, `vad`, 0,7 s, keyterms ErgoHub, project, passkey). `Cache-Control: no-store`.
    - `POST /speech`: `text` 1–400 χαρακτήρες, `purpose` answer, card ή notice, `previousRequestIds` έως 3 με μοτίβο `[A-Za-z0-9._:-]{1,128}`. PCM16 24 kHz σε stream, με flush ανά chunk και headers `X-Voice-Format`, `X-Voice-Request-Id` (μόνο όταν το στέλνει το ElevenLabs), `X-Accel-Buffering: no` και `no-store`.
    - Το stream είναι σύγχρονο, όχι async, γιατί το async timeout του Tomcat είναι 30 s. Αν το ElevenLabs κόψει τη ροή μετά το πρώτο byte, η απάντηση ακυρώνεται (η σύνδεση κλείνει χωρίς τελικό chunk), ώστε ο browser να τη δει ως αποτυχία και όχι ως κανονικό τέλος. Αν φύγει ο browser (barge-in), η αντιγραφή σταματά ήσυχα και το upstream κλείνει.
    - Το `detail` είναι σταθερό ανά κωδικό και δεν περιέχει ποτέ κείμενο του upstream. Μόνο το `VOICE_BAD_REQUEST` λέει τι έφταιξε.
    - Logs μόνο με metadata: user id, purpose, χαρακτήρες, credits, bytes, TTFB, διάρκεια, request id, κωδικός. Ποτέ κείμενο ή ήχος.
  - **`voice_not_found`:** η φωνή κλείνει ως το επόμενο restart. Το `/config` δίνει `enabled:false`, token και speech δίνουν 503 χωρίς κλήση, και γράφεται ένα ERROR. Εφεδρική φωνή δεν υπάρχει (§11).
  - **Dry-run** (`app.voice.dry-run=true`): δουλεύει και χωρίς κλειδί. Ψεύτικο token `dry-run-…` και σιωπή 50 ms ανά χαρακτήρα (200 ms–5 s), με header `X-Voice-Dry-Run: true`, χωρίς budget και χωρίς κλήση. Allowlist, έλεγχοι και limiter ισχύουν κανονικά.
  - **Ανοιχτό 1 του P2α, επιστροφή:** το `VoiceException` λέει πλέον αν η αποτυχία ήταν σίγουρα δωρεάν (`refundable`): HTTP σφάλμα πριν από τον ήχο, κλειδί που λείπει, σύνδεση που δεν έγινε ποτέ. Timeout, κενή απάντηση 200 και κομμένο stream δεν επιστρέφονται, γιατί μπορεί να χρεώθηκαν.
    - Νέα `refundSpeech` και `refundSttToken` στον `VoiceBudget`. Επιστρέφουν πάντα τα credits, και τους χαρακτήρες της μέρας μόνο αν δεν άλλαξε η μέρα της Αθήνας. Επιστροφή χωρίς αντίστοιχη χρέωση δεν κάνει τίποτα.
    - Το token επιστρέφεται σε κάθε αποτυχία, γιατί χωρίς token δεν ανοίγει session.
  - **Ανοιχτό 2 του P2α, καθυστέρηση υπολοίπου:** νέο `app.voice.balance-settle-window`, default PT15M, χωρίς γραμμή στο `application.properties`. Μετά από νέα ανάγνωση ο budget συνεχίζει να αφαιρεί ό,τι δόθηκε έως 15 λεπτά πριν από αυτήν. Μια χρέωση μπορεί έτσι να μετρηθεί δύο φορές, που είναι η ασφαλής πλευρά: ο πολλαπλασιαστής 1,0 είναι ήδη περίπου 5 φορές το κόστος που μετρήθηκε. Απέρριψα το «κράτα το ελάχιστο που διάβασες», γιατί δεν συνέρχεται ποτέ από διπλομέτρημα.
    - Πρόταση: στο live smoke του P2δ μετράμε την πραγματική καθυστέρηση με δωρεάν GET, και το παράθυρο προσαρμόζεται.
  - **Tests:** `VoiceBudgetTest` 23 (+7), `ElevenLabsClientTest` 35 (νέες στήλες για `refundable` και status), `VoiceConfigTest` 13. ITs με το stub: `VoiceDisabledIT` 3, `VoiceControllerIT` 33, `VoiceWithoutCredentialsIT` 1, `VoiceDryRunIT` 5.
    - Οι δύο τελευταίες κλάσεις είναι πέρα από το §13: χρειάζονται άλλες ρυθμίσεις, άρα άλλο context.
    - Πρώτα red (compile), μετά 113/113 στο package `voice`. Στα logs των ITs δεν εμφανίζονται οι δοκιμαστικές τιμές κλειδιού και ID. `spotless:apply` μόνο στα αρχεία του `voice`.
  - **Πλήρες suite:** `./mvnw -B test` 1714 tests (1665 + 49), 0 failures, 0 errors, 0 skipped, BUILD SUCCESS, 2:49. Ο Ryuk έφυγε μόνος του.
  - **Guard:** 7 PASS, και ο έλεγχος του voice ID έτρεξε (27 αλλαγμένα αρχεία και `frontend/dist`).
  - **Μένουν ανοιχτά:** το abort του stream ελέγχθηκε μόνο με MockMvc, όχι σε πραγματικό Tomcat. Το 429 του ElevenLabs μένει `VOICE_UNAVAILABLE` (P2β). Ο limiter κρατά τη θέση και όταν το request αποτύχει αργότερα. Το `maxCharsPerAnswer` (1.200) το ελέγχει μόνο ο browser, γιατί ο backend βλέπει μία πρόταση τη φορά.
- **Έγινε (P2β, GO 13-12):** με TDD. Καμία κλήση στο ElevenLabs· τα tests μιλούν μόνο με τοπικό stub.
  - **`ElevenLabsClient`** (`AutoCloseable`, κλείνει μαζί με το context):
    - `balance()`: `GET /v1/user/subscription`, υπόλοιπο = `character_limit − character_count`. Χωρίς κλειδί ή ID δεν στέλνει τίποτα. Κάθε αποτυχία (HTTP σφάλμα, πεδίο που λείπει, απάντηση που δεν είναι JSON, δίκτυο) δίνει κενό, άρα ο budget αρνείται (fail-closed).
    - `sttToken()`: `POST /v1/single-use-token/realtime_scribe?max_session_duration_seconds=90` και διαβάζει το `token`. Το σχήμα βγήκε από το πλάνο και δεν έχει επαληθευτεί με ζωντανή κλήση· ελέγχεται στο live smoke του P2δ.
    - `speak(text, previousRequestIds)`: `POST /v1/text-to-speech/{voice}/stream?output_format=pcm_24000` με `xi-api-key` και body με τις ρυθμίσεις του P1γ. Το `previous_request_ids` μπαίνει μόνο όταν υπάρχουν IDs· με περισσότερα από 3 πετά `IllegalArgumentException` πριν στείλει οτιδήποτε. Επιστρέφει `Speech` με `requestId` (από το header `request-id`), `firstByteMillis` και το stream του ήχου, για το log του P2γ.
  - **Απόκλιση από το §9:** το JSON (υπόλοιπο, token) περνά από `RestClient`, το TTS όμως πάει απευθείας στον `HttpClient` του JDK. Στο Spring 6.2.1 το read timeout του `JdkClientHttpRequestFactory` είναι συνολικό: όταν λήξει, κλείνει το body ακόμη και στη μέση του stream (το είδα στο bytecode με `javap`), άρα θα έκοβε τις μεγάλες απαντήσεις.
    - Χρόνοι: connect 3 s· JSON 10 s· πρώτο byte 5 s (το `VOICE_TIMEOUT` του §10)· μετά το πρώτο byte όριο 30 s για όλο το stream. Το P1γ μέτρησε έως 17 ms ανά χαρακτήρα μετά το TTFB, δηλαδή περίπου 7,4 s για 400 χαρακτήρες.
    - Τα δύο όρια τα κρατά το `StreamDeadline`: όταν λήξει ο χρόνος κλείνει το body, και η ανάγνωση που περιμένει παίρνει `IOException`. Redirects κλειστά.
  - **`VoiceException`** με τους 7 κωδικούς του §10 και το HTTP status του καθενός. Δεν κρατά cause, γιατί το URL της αιτίας περιέχει το voice ID.
  - **Χαρτογράφηση σφαλμάτων upstream:** 402, ή `detail.status`/`detail.code` που περιέχει «quota» → `VOICE_QUOTA`. Timeout (πριν από τα headers, πριν από το πρώτο byte ή στο όριο του stream) → `VOICE_TIMEOUT`. Όλα τα άλλα → `VOICE_UNAVAILABLE`: `voice_not_found`, `invalid_api_key`, 5xx, άλλα 4xx, κενός ήχος, σφάλμα δικτύου, κλειδί ή ID που λείπει.
    - Το 429 του ElevenLabs το έβαλα στο `VOICE_UNAVAILABLE`. Ο πίνακας του §10 δεν το αναφέρει, και το `VOICE_RATE_LIMITED` αφορά τον δικό μας limiter. Αν το θες αλλιώς, αλλάζει σε μία γραμμή.
    - Το `detail.message` δεν διαβάζεται ποτέ, γιατί μπορεί να επαναλαμβάνει το voice ID. Σε logs και μηνύματα μπαίνει μόνο το HTTP status και ένας κωδικός που ταιριάζει στο `[a-z0-9_]{1,64}`.
  - **`VoiceConfig`:** νέο bean `elevenLabsClient`. Ο `voiceBudget` παίρνει πλέον `client::balance`, με την cache των 5 λεπτών του P2α.
  - **Tests:** `ElevenLabsClientTest` 35, με stub σε JDK `HttpServer` στο 127.0.0.1: σχήμα των requests, χαρτογράφηση σφαλμάτων, υπόλοιπο, `previous_request_ids` έως 3, timeouts. Ένα test ελέγχει ότι καμία αποτυχία δεν κουβαλά το κλειδί ή το voice ID, ούτε στο μήνυμα ούτε στις αιτίες.
    - `VoiceConfigTest` 13 (+1): το bean του client· δύο αιτήματα κάνουν μία μόνο ανάγνωση υπολοίπου (cache)· χωρίς κλειδί ή ID ο budget αρνείται χωρίς καμία κλήση.
    - Πρώτα red (compile, μετά 2 αποτυχίες στο `VoiceConfigTest`), μετά 64/64 στο package `voice`. Ένα mutation check έδειξε ότι ένας wrapper για το όριο του stream ήταν περιττός (το stream του JDK πετά ήδη `IOException` μόλις κλείσει) και αφαιρέθηκε. `spotless:apply` μόνο στα αρχεία του `voice`.
  - **Πλήρες suite:** `./mvnw -B test` 1665 tests (1629 + 36), 0 failures, 0 errors, 0 skipped, BUILD SUCCESS, 2:08. Ο Ryuk έφυγε μόνος του.
  - **Guard:** 7 PASS, και ο έλεγχος του voice ID έτρεξε (17 αλλαγμένα αρχεία και `frontend/dist`).
  - **Ανοιχτά για το P2γ:** controller, `VoiceDisabledIT`, `VoiceControllerIT`, dry-run, και τα δύο ανοιχτά του P2α για τον budget. Το `voice_not_found` φτάνει ήδη στον controller ως `VOICE_UNAVAILABLE` χωρίς λεπτομέρειες· το «η φωνή κλείνει και σε ρωτώ» του §11 μένει για τον controller ή τη λειτουργία.
- **Έγινε (P2α, GO 13-12):** package `dit.hua.gr.backend.voice`, με TDD. Καμία κλήση στο ElevenLabs.
  - **`VoiceProperties`** (`app.voice`): `enabled`, `allowed-users`, `api-key`, `voice-id`, `dry-run`, `min-reserve-credits` 10.000, `tts-credit-multiplier` 1,0. Ομάδες `limits.*` (400 / 1.200 / 2.000 / 6.000 / 6 / 30 / 90 s), `tts.*` με τις τιμές του P1γ και `stt.model` = `scribe_v2_realtime`.
    - Πέρα από το §9 μπήκαν τέσσερα πεδία: `base-url` (για το stub του P2β), `stt-credits-per-minute` 24 (το πάνω άκρο του 18–24 που μετρήθηκε, για τον τύπο του §5α), `balance-cache-ttl` PT5M και `tts.previous-requests` 3.
    - `allows(username)`: ακριβές ταίριασμα, κενή λίστα σημαίνει κανείς. `hasCredentials()`: χρειάζονται και τα δύο. Το `toString()` δεν τυπώνει ποτέ κλειδί ή ID.
  - **`VoiceBudget`:** `trySpeech(userId, chars)`, `trySttToken(userId)`, `dailyCharsLeft(userId)`. Επιστρέφει `Outcome`: `GRANTED`, `USER_DAILY_LIMIT`, `TOTAL_DAILY_LIMIT`, `LOW_RESERVE`, `BALANCE_UNREADABLE`. Ο controller του P2γ τα κάνει όλα `VOICE_BUDGET`, άρα το `VoiceException` δεν χρειάστηκε ακόμη.
    - Δίνει μόνο αν υπόλοιπο − κόστος ≥ απόθεμα. TTS = ⌈χαρακτήρες × πολλαπλασιαστής⌉· STT = ⌈90 s × 24 / 60⌉ = 36 ανά token.
    - Το υπόλοιπο έρχεται από `Supplier<OptionalLong>`. Κενό ή εξαίρεση σημαίνει `BALANCE_UNREADABLE` (fail-closed), και το ίδιο όταν λήγει η cache και η νέα ανάγνωση αποτυγχάνει.
    - Ημερήσιοι μετρητές με μηδενισμό στα μεσάνυχτα ώρας Αθήνας (`ClockConfig.PLATFORM_ZONE`). Το STT token δεν μετρά χαρακτήρες, αλλά απορρίπτεται όταν τελείωσε η μέρα του χρήστη ή η συνολική.
    - Ανοιχτά για το P2γ: (1) ένα request που αποτυγχάνει upstream μετρά κανονικά, δηλαδή δεν γίνεται επιστροφή· (2) το `/v1/user/subscription` καθυστερεί (P1γ: 39.412 αντί 39.205), και μετά από κάθε νέα ανάγνωση ο μετρητής «από τότε» μηδενίζεται, άρα το υπόλοιπο μπορεί να βγει μεγαλύτερο κατά ό,τι δεν έχει ακόμη καταγραφεί. Το φράζει το συνολικό ημερήσιο όριο.
  - **`VoiceConfig`:** `@ConditionalOnProperty(app.voice.enabled=true)` και `@EnableConfigurationProperties`. Beans `voiceBudget`, `voiceSttTokenLimiter` (6/λεπτό) και `voiceSpeechLimiter` (30/λεπτό). Ο budget παίρνει προς το παρόν `OptionalLong::empty`, άρα αρνείται τα πάντα ώσπου το P2β να συνδέσει την ανάγνωση υπολοίπου του client. Με ανοιχτό flag χωρίς κλειδί ή ID γράφει warning και η εκκίνηση δεν αποτυγχάνει. Δεν υπάρχει `@ConfigurationPropertiesScan`, άρα με κλειστό flag δεν φορτώνεται ούτε το `VoiceProperties`.
  - **`application.properties`:** 9 γραμμές `app.voice.*` με σχόλια, στο τέλος. `enabled=false` σταθερό· `allowed-users`, `dry-run`, πολλαπλασιαστής και ημερήσια όρια από env (`APP_VOICE_*`)· κλειδί και ID από `ELEVENLABS_API_KEY` και `ELEVENLABS_VOICE_ID`.
  - **Tests:** `VoiceBudgetTest` 16 και `VoiceConfigTest` 12 (binding, beans υπό συνθήκη, οι ίδιες οι γραμμές του αρχείου). Πρώτα red (compile, και μετά το test του αρχείου πριν μπουν οι γραμμές), μετά 28/28. `spotless:apply` μόνο στα αρχεία του `voice`.
  - **Πλήρες suite:** `./mvnw -B test` 1629 tests (1601 + 28), 0 failures, 0 errors, 0 skipped, BUILD SUCCESS, 2:17. Ο Ryuk των Testcontainers έφυγε μόνος του· κανένα container δεν έμεινε.
  - **Guard:** 7 PASS, και ο έλεγχος του voice ID έτρεξε (όχι SKIP).
- **P1γ (GO 13-12):** Γύρος B στον v4 Turbo με norm auto, similarity 0,75, style 0, speed 1,0, speaker boost και `language_code=el`.
  - Σενάριο: ο Γύρος A κανονικοποιημένος με το χέρι (δύο φορές «Έργο Χαμπ», «στις επτά παρά τέταρτο το απόγευμα»). 627 χαρακτήρες, 13 requests ανά σετ, mp3 όπως στον Γύρο A.
  - Σετ: B1 με stability 0,5 (έλεγχος), B2 με 0,35, B3 με 0,25. Όλα στέλνουν `previous_request_ids` (έως 3, από το ίδιο σετ), όπως η παραγωγή (§10). Ο Γύρος A πιθανότατα δεν είχε stitching: το mapping του δεν έχει τέτοια στήλη και το script του δεν σώθηκε.
  - Κόστος: E ≈ 941 με τον τύπο (× 0,5), ≈370 με τον ρυθμό του P1β· C = 1.200· B0 = 39.577· για το demo στη χειρότερη 30.977· S έως 1.623.
  - Κανόνας επιλογής: του §5, τυφλή βαθμολόγηση με βάρη και gates. Επιπλέον, χαμηλότερο stability αντικαθιστά το 0,5 μόνο αν έχει μεγαλύτερο σταθμισμένο σύνολο από το B1 και δεν χάνει βαθμό ούτε στην Προφορά ούτε στους Αριθμούς. Για το «Έργο Χαμπ» και για την ώρα ο owner απαντά χωριστά ναι ή όχι. Με όχι, η γραφή αλλάζει στο lexicon πριν από το P4β.
  - Script: `tools/voice-eval/tts_eval.py` (μόνο stdlib) και `tools/voice-eval/script_el_p1g.txt`, uncommitted. Υποεντολές `run --dry-run` (δωρεάν preflight με τους κανόνες στάσης), `run` και `reconcile`.
  - **Έγινε (13-12):** 39 requests, όλα 200. Το API δέχτηκε τα `previous_request_ids`: 30 requests με 3, και από 3 με 0, 1 και 2. Κανένα request id δεν έλειψε.
    - TTFB p50/p95 (n=13) ανά τυφλό κωδικό: K 298/543, A 314/502, X 327/563 ms. Όλα περνούν το gate. Δεν υπήρξε cold request όπως στον Γύρο A: το πρώτο κάθε σετ ήταν 300–604 ms.
    - Κόστος από το `/v1/usage/character-stats`: 372 credits (≈0,2 ανά χαρακτήρα), με εκτίμηση 940,5. Το `/v1/user/subscription` έδειχνε ακόμη 39.412 λόγω καθυστέρησης· το πραγματικό υπόλοιπο είναι 39.205.
    - Το header `x-character-count` δεν ήρθε σε κανένα request.
    - Αρχεία στο `~/Documents/ergohub-voice-eval/`: `K-`, `A-`, `X-01…13.mp3` και `-all.mp3`, `round-b-measurements.csv`, το φύλλο `round-b-scores.csv` και το `round-b-mapping-OPEN-AFTER-SCORING.csv`, που ανοίγει μετά τη βαθμολόγηση.
  - **Βαθμολόγηση (13-12):** ο owner έδωσε 5/5 σε όλα τα κριτήρια και στα τρία σετ, άρα σταθμισμένο σύνολο 100 στο καθένα. Τα βρήκε «πολύ ανθρώπινα και φυσικά». Το «Έργο Χαμπ» ακούγεται σωστά, και οι αγγλικοί όροι επίσης. Για την ώρα σημειώθηκε ναι, με βάση το 5 στους Αριθμούς· δεν την αξιολόγησε χωριστά.
  - Mapping: X = B1 (0,5), A = B2 (0,35), K = B3 (0,25).
  - **Απόφαση με τον κανόνα:** ισοβαθμία, οπότε το stability μένει 0,5. Οι ρυθμίσεις για την παραγωγή είναι `eleven_v4_turbo`, `apply_text_normalization` auto, `language_code=el`, stability 0,5, similarity 0,75, style 0, speed 1,0, speaker boost, και `previous_request_ids` έως 3 από την ίδια απάντηση.
  - Το «ρομποτικό» του Γύρου A δεν ακούγεται πια, ούτε με stability 0,5. Από τον Γύρο A άλλαξαν δύο πράγματα: το stitching και η κανονικοποίηση σε 3 από τις 13 προτάσεις. Η πιθανότερη αιτία είναι η έλλειψη stitching, αλλά η επίδραση του καθενός δεν απομονώθηκε.
  - Η γραφή «Έργο Χαμπ» και η μορφή της ώρας στο §10 μένουν όπως είναι.
- **Έγινε (ακρόαση Γύρου A):** τυφλή ακρόαση από τον owner και αποκάλυψη του mapping.
  - Κατάταξη: 1ο το P = v4 Turbo, norm auto (321/520 ms). 4ο–5ο το D = Flash v2.5, norm on (365/550). Το W = Flash v2.5, norm auto (333/1746) αποτυγχάνει στο p95.
  - **Μοντέλο: `eleven_v4_turbo`, `apply_text_normalization` auto**, νικητής με τον κανόνα του §5.
  - P-04: το TTS λέει «στις 6:45» για το 18:45. Είναι λάθος του TTS, όχι του STT. Ο owner θέλει «στις επτά παρά τέταρτο το απόγευμα».
  - P-08: «Πότε πληρώνεσαι; Ποτέ πριν από την παράδοση.» ακούγεται καθαρό. Η φράση που επινόησε το Scribe μετά την πρόταση 8 ήταν λάθος μόνο του STT.
  - Το «ErgoHub» ακούγεται «ΈργκοΧαμπ» στο P-all και σε άλλα αρχεία του P, δηλαδή σε όλο το σετ. Ο owner θέλει «Έργο Χαμπ».
  - Σχόλιο του owner: «λίγο ρομποτικό». Πιο φυσική εκφορά (χαμηλότερο stability) μόνο με P1γ και GO.
- **Έγινε (P1β):** Γύρος A και STT smoke, με GO του owner, ο οποίος αποδέχτηκε το notice period των 30 ημερών. Μόνο ο Stefanos.
  - TTS: 3 σετ × 13 προτάσεις (599 χαρακτήρες): v4 Turbo (norm auto), Flash v2.5 (auto), Flash v2.5 (on). TTFB p50/p95 (n=13): 321/520, 333/1746, 365/550 ms. Το πρώτο request κάθε σετ είναι cold (1,7–1,9 s), και κάθε request ανοίγει νέα TLS σύνδεση. Το Flash auto αποτυγχάνει στο gate p95 λόγω δύο cold requests.
  - Πραγματικό κόστος (`/v1/usage/character-stats`): TTS 354 (118 ανά σετ, ≈0,2 credits/χαρακτήρα), όχι 898,5 όπως στην εκτίμηση. STT: 69 για ~2,5 λεπτά (≈18–24/λεπτό).
  - Έλεγχος με STT (Scribe realtime): οι αριθμοί σωστοί σε v4 Turbo και Flash on, λάθος σε Flash auto («1 000», «10,8», «1320», «3/27»). Με keyterms το ErgoHub γράφεται σωστά, χωρίς «Εργο Hub». Το 18:45 διαβάζεται ως «6:45» σε v4 Turbo και Flash on· θέλει ακρόαση.
  - Το Scribe realtime επινόησε επαναλαμβανόμενη φράση σε 3 από τις 4 μεγάλες ροές (~50 s). Στο σετ του v4 Turbo συνέβη πάντα μετά την πρόταση 8, και με keyterms. Το Flash on με keyterms βγήκε καθαρό.
  - Ο v4 δεν χρειάστηκε (δύο ρυθμίσεις περνούν τα gates). Γύροι «Αριθμοί» και B δεν έτρεξαν.
  - Ήχος, μετρήσεις, τυφλή αντιστοίχιση και ledger στο `~/Documents/ergohub-voice-eval/`. Η τυφλή βαθμολόγηση από τον owner εκκρεμεί.
- **Έγινε (P1α):** δωρεάν έλεγχος του §5, μόνο GET, καμία χρεώσιμη κλήση. Το env υπάρχει (600, φάκελος 700) με τις δύο μεταβλητές.
  - `/v1/user` 200 και `/v1/user/subscription` 200: Starter, active, B0 = 40.000 (0 / 40.000), `can_extend_character_limit` και `allowed_to_extend_character_limit` false, extensions 0, ανανέωση 12-01-2027. Overage δεν γίνεται.
  - `/v1/voices/{id}` 200: όνομα Stefanos, professional, `sharing.status` copied, στο My Voices (`/v2/voices`), `disable_at_unix` null, `rate` 1,0, ελληνικά verified σε v4, v4 Turbo, Flash v2.5, Turbo v2.5, Multilingual v2. Το ID ταιριάζει με αυτό που έδωσε ο owner (σύγκριση χωρίς εκτύπωση).
  - `/v1/models` 200: v4 Turbo 0,5, Flash v2.5 0,5, Turbo v2.5 0,5, v4 1,0, Multilingual v2 1,0, όλα με ελληνικά.
  - Ανοιχτά: `sharing.notice_period` = 30 (ο §5 ζητά «χωρίς notice period», αλλά δεν υπάρχει προγραμματισμένη απόσυρση)· η άδεια χρήσης σε εφαρμογή και το όριο 15.000 του κλειδιού δεν φαίνονται στο API· τα δικαιώματα TTS/STT του κλειδιού δεν δοκιμάστηκαν. Θέλουν απόφαση ή επιβεβαίωση του owner.
  - Πίνακας κόστους P1: E ≈ 711, C = 2.500, B0 = 40.000, μετά 39.289 (χειρότερο 37.500), για το demo στη χειρότερη 30.100, S = 0. Όλοι οι κανόνες στάσης του §5α περνούν.
- **Έγινε (P0b):** το P0b ολοκληρώθηκε. Τρία commits στο `feature/voice-mode`, χωρίς push:
  - `b613c68` docs(plans): add voice mode plan
  - `7e063e7` chore(voice): add zero-impact guard and dist baseline
  - `286b26a` test(assistant): capture voice-off baseline
  - T1 (`AssistantPanel.voiceOff.test.tsx`): πραγματικό `useAssistant` και `streamChat`, mock μόνο στο `fetch` (SSE fixture με text και citation) και στο `assistantMemory`. Τρία snapshots: panel σε αδράνεια, panel μετά την απάντηση, και το body του `/assistant/chat` (`locale`, `message`, `route_hint`), μαζί με assert σε url, method και headers. Η τελική μορφή πέρασε 3 φορές μόνο του και μία στο πλήρες suite, χωρίς αλλαγή σε υπάρχον αρχείο (`git diff a510cf3 -- frontend/src` κενό εκτός του T1).
  - Πριν από το τρίτο commit: `vitest run` 101 αρχεία, 867 tests (865 + 2 του T1), όλα πέρασαν· `lint` και `typecheck` καθαρά. Guard πριν από κάθε commit: 6 PASS, SKIP στο voice ID.
  - Η ενημέρωση αυτής της ενότητας και του checklist μένει uncommitted.
- **Έγινε (P5, 14-12 και 15-12):** το P5 έκλεισε. Πέντε commits στο `feature/voice-mode`, χωρίς push: `e12892b` (STT tokens από τον backend), `3d21b2f` (`scribeClient` με ένα reconnect), `50d2983` (capture σε PCM 16 kHz), `5ca38ae` (δόνηση έναρξης και τέλους), `a5a561d` (μικρόφωνο στο UI).
  - Πριν από τα commits: `vitest run` 125 αρχεία, 1.303 tests, όλα πέρασαν· `lint` και `typecheck` καθαρά· guard 7 PASS. Build με κλειστό flag: 26 αρχεία, CSS ίδιο sha256 με τη baseline, κανένα ίχνος φωνής (το `audioworklet` στο `index-*.js` είναι η λίστα preload του React DOM). Chunk του VoiceLayer με ανοιχτό flag: 44,53 kB JS (17,83 gzip), 3,46 kB CSS (1,32 gzip).
  - Πλήρες απομονωμένο stack (GO 14-12): Postgres με pgvector και το seed του `Freelance-rag/seed-assets` (28 λογαριασμοί, 61 project), knowledge του worktree με απομονωμένο ingest (157 items, 600 chunks), backend στο :8099, βοηθός στο :8091 (`claude-cli`), ergohub-mcp `399c017` στο :8092, Vite στο :5174. Μόνο για το stack: `APP_REGISTRATION_MAX_PER_HOUR=500` για το seed και τρεις χρήστες στο `APP_VOICE_ALLOWED_USERS`. Teardown 15-12, 10:38: containers, volume, network και `$VS` σβησμένα, κανένα process ζωντανό, τα 6 containers του :3020 με τα ίδια IDs και σταματημένα.
  - Desktop (Brave, 14-12, 12:05–12:42): οι 2 πρώτες φράσεις «πεντακάθαρα» κατά τον owner. WER σε 3 φράσεις από το σενάριο (23 λέξεις): 17–22% (στόχος ≤10%, δείγμα μικρό)· keyterms 6/6. Λάθη: «ενεργοποιώ το» → «ένα ergoπιο», «Θέλω ένα» → «Σερλόενα». Το μπλοκ σταμάτησε στο `USER_DAILY_LIMIT` (2.000 χαρακτήρες TTS ανά χρήστη· ο owner κράτησε τα όρια ως έχουν).
  - iPhone (Safari μέσω HTTPS στο LAN με `socat` και αυτο-υπογεγραμμένο πιστοποιητικό, προσωρινός κανόνας ufw από τον owner): όλες οι ερωτήσεις δούλεψαν. Android: δεν δοκιμάστηκε, πάει στο P7. Μετά έγινε demo στον browser με τον `kyma_sailing`.
  - Credits: P5 = 1.103 (desktop 426, iPhone και demo 677), ταβάνι 2.000. Ledger: `P5-desktop`, `P5-iphone-demo`.
- **Εύρημα (P5, 14-12, 12:40): η μετάβαση σε άλλη ομάδα διαδρομών κόβει τη φωνή.** Ο owner άκουγε απάντηση για τα passkeys και πάτησε «Ασφάλεια» χωρίς να αγγίξει το μικρόφωνο· η φωνή σταμάτησε.
  - Αιτία: ο `AssistantLauncher` ζει μέσα στο `RoleShell`, και κάθε ομάδα διαδρομών έχει δικό της `RoleShell` (`ClientRoutes.tsx`, `AccountRoutes.tsx:13` κ.ά.). Από `/client/...` σε `/account/security` το React καταργεί το πλαίσιο μαζί με τον βοηθό, οπότε τρέχει το cleanup του `useVoiceController` (`endTurn`). Πιθανότατα κόβεται με τον ίδιο τρόπο και γραπτή απάντηση που έρχεται εκείνη τη στιγμή (δεν δοκιμάστηκε).
  - Επιθυμητό, κατά τον owner: όσο είναι συνδεδεμένος, η φωνή και η απάντηση συνεχίζουν σε κάθε σελίδα της εφαρμογής, ώστε να ακολουθεί τις οδηγίες την ώρα που ακούγονται. Το sign out κόβει. Οι απαντήσεις μένουν πάντα με βάση τον ρόλο και τα δικαιώματα.
  - Διόρθωση: ο βοηθός στήνεται μία φορά πάνω από τις διαδρομές του συνδεδεμένου χρήστη, με test πρώτα. Είναι έξω από το `frontend/src/voice/`, άρα ξεχωριστή αλλαγή με δικό της GO. Θέση στο πλάνο: στο P6 (§15), πριν από τη σύγκριση του P7, με το T1 πράσινο.
  - **Πρόταση (15-12, εγκρίθηκε και έγινε, με τις αλλαγές του «Έγινε (P6, μέρος 2)» πιο κάτω):** νέο layout route `SignedInLayout` στο `App.tsx`, γύρω από τα `/admin/*`, `/client/*`, `/freelancer/*` και `/account/*`: `<Outlet />` και ένας `AssistantLauncher variant="pill"` με `key` το `username:role` της session. Το `RoleShell` χάνει τη γραμμή του launcher. Test πρώτα (`SignedInLayout.test.tsx`, MemoryRouter): ανοιχτός πίνακας με απάντηση σε ροή στο `/client/projects`, μετάβαση στο `/account/security`: ίδιο στοιχείο πίνακα, η ροή δεν ακυρώνεται· μετάβαση στο `/login`: ο πίνακας φεύγει. Το T1 δεν αγγίζεται (αποδίδει το panel μόνο του). Στο γραπτό chat: η απάντηση και το ανοιχτό panel επιβιώνουν κι αυτά στην αλλαγή ομάδας. Αρχεία: `App.tsx`, `layouts/RoleShell.tsx`, νέο `layouts/SignedInLayout.tsx` και το test του· πιθανότατα και το ALLOWED του guard.
  - **Συμπλήρωμα στην πρόταση (15-12, ανάγνωση κώδικα, καμία αλλαγή):**
    - Το `layouts/__tests__/RoleShell.test.tsx` ελέγχει ότι το `RoleShell` στήνει τον launcher για κάθε ρόλο. Οι έλεγχοι μεταφέρονται στο `SignedInLayout.test.tsx`, άρα αλλάζει και υπάρχον test.
    - Οι πηγές μιας απάντησης ανοίγουν το `/policies/...` (`CitationCard.tsx`), που είναι δημόσια διαδρομή και μένει έξω από το `SignedInLayout`. Εκεί, όπως και στα `/jobs`, `/talent` και `/freelancers/...`, η φωνή θα συνεχίσει να κόβεται. Αν ο owner τη θέλει και εκεί, το layout πρέπει να καλύψει και αυτές τις σελίδες για συνδεδεμένο χρήστη, χωρίς να διπλασιαστεί ο launcher του `Landing`. Χρειάζεται απόφασή του.
    - Το `IdleSessionGuard` και η καμπάνα μένουν στο `RoleShell`.
- **Εύρημα (P5, 14-12): το ημερήσιο όριο φαίνεται σαν βλάβη.** Το `VOICE_BUDGET` δείχνει το ίδιο μήνυμα με τη βλάβη («Η φωνή δεν είναι διαθέσιμη τώρα.», `voice/strings.ts`). Ο owner το διάβασε ως σφάλμα. Διόρθωση μέσα στο `voice/`, με test πρώτα: δικό του μήνυμα, π.χ. «Έφτασες το σημερινό όριο φωνής. Συνέχισε με κείμενο.» Θέση: P6. Το ίδιο το όριο δεν αλλάζει (απόφαση owner). **Λύθηκε στο P6 (15-12):** «Έφτασες το όριο φωνής για σήμερα.», χωρίς «Δοκίμασε ξανά», με κύριο κουμπί το «Μόνο κείμενο» (TTS και STT).
- **Εύρημα (P5, 14-12): από το «μόνο ακρόαση» δεν γυρίζεις στο μικρόφωνο.** Με `consent.microphone:false` στο localStorage (`ergohub.voice.<hash>`), κάθε πάτημα ανοίγει ξανά μόνο ακρόαση: καμία κάρτα συγκατάθεσης, κανένα `getUserMedia`. Ο owner χρειάστηκε να σβήσει το localStorage. Διόρθωση μέσα στο `voice/` (`useVoiceController`, `onVoice`), με test πρώτα: σε μόνο ακρόαση το κουμπί προσφέρει ξανά τη συγκατάθεση του μικροφώνου. Θέση: P6. **Λύθηκε στο P6 (15-12):** σε μόνο ακρόαση το κουμπί λέγεται «Ενεργοποίηση μικροφώνου» και ανοίγει την κάρτα· το «Όχι τώρα» και το Escape γυρίζουν στη μόνο ακρόαση, με το focus στο κουμπί.
- **Εύρημα (P5, 14-12): το keyterm «ErgoHub» πιθανότατα παραμορφώνει λέξεις που αρχίζουν από «εργο-».** «ενεργοποιώ το» → «ένα ergoπιο». Τα keyterms είναι στον backend (`VoiceController.java:55`), έξω από το `voice/`. Θέση: P7, με μέτρηση WER με και χωρίς το keyterm στις ίδιες φράσεις· αλλαγή στον backend μόνο με GO.
- **P6, μέρος 1 (15-12, 10:55–11:30); από αυτό μπήκαν σε commit μόνο τα δύο fixes, το orb απορρίφθηκε (πιο κάτω):**
  - Νέα: `voice/orb/orbState.ts` (σειρά των 10 καταστάσεων), `voice/orb/articulation.ts` (συλλαβές, κίνηση Ζ, εξομάλυνση, φωνή χρήστη με hysteresis), `voice/ui/VoiceOrb.tsx`· `audioQueue.level()` (RMS ανά 12 ms του ήχου που ακούγεται τώρα)· η ένταση του μικροφώνου ανά frame στον controller· το orb στην αριστερή στήλη της VoiceBar (64/56 px, κινητό 48/44 px)· το orb της κεφαλίδας κρύβεται με 360 ms μόνο από το `voice.css` (`:has([data-voice-open])`).
  - Έλεγχοι: suite 128 αρχεία, 1.336 tests, όλα πέρασαν· lint και typecheck καθαρά· build με κλειστό flag 26 αρχεία, CSS `index-BhJOlc67.css` με το sha της baseline, κανένα ίχνος φωνής· chunk VoiceLayer με ανοιχτό flag 48,60 kB JS (gzip 19,40) και 4,98 kB CSS (P5: 44,53 kB)· guard 7/7 PASS. Η λέξη `grow` σε μεταβλητή έβγαζε κλάση του Tailwind· έγινε `swell`.
  - Screenshots: ένα ανά κατάσταση (10), σε harness του Vite στο scratchpad, χωρίς δίκτυο και χωρίς ElevenLabs, όχι στο repo. Το μήνυμα του ορίου κοβόταν στις δύο γραμμές και έγινε πιο σύντομο.
  - accessibility-review: το orb είναι `aria-hidden`, η κατάσταση λέγεται στη γραμμή και στο `role=status`· το σφάλμα έχει κείμενο και περίγραμμα, όχι μόνο γκρι· reduced motion: ακίνητο και χωρίς μετάβαση στην κεφαλίδα. vercel-web-design-guidelines: δύο ήπιες παρατηρήσεις, που μένουν όπως είναι: η περιστροφή αλλάζει το `--orb-r` (repaint του gradient, όχι compositor), όπως ορίζει το §8· η κεφαλίδα κινεί `width` και `margin` για 360 ms, μία φορά.
  - Δεν μπήκε: η compact μπάρα των 56 px με ανοιχτό πληκτρολόγιο (orb 32 px, §7), που δεν υπάρχει ακόμη.
- **Commits του P6 (15-12, 11:45, με έγκριση, χωρίς push):** `2eb7a4e` fix(voice): give the daily voice limit its own message· `b5a40f5` fix(voice): offer the microphone again from listening only. Πριν από το καθένα: τα tests της φωνής στο ακριβές στάδιο του commit (αντίγραφο έξω από το repo, 433 και 436 passed), typecheck και ESLint καθαρά, guard 7/7 PASS.
- **Δοκιμή του owner στο πλήρες stack (15-12, 11:31–11:40):** το stack του P5 ξανασηκώθηκε με τον κώδικα του P6 (dry-run off, `APP_VOICE_ALLOWED_USERS=voice-smoke,orizon_metaforiki,kyma_sailing`, seed 61 project, knowledge 157 items / 600 chunks, :8099/:8091/:8092/:5174). **Τρέχει ακόμη**, με `$VS=/home/papadooo/.cache/ergohub-voice-stack`. Teardown όπως στο P5 (containers με `label=ergohub.stack=voice`, volume, network, pids στο `$VS/run`, `$VS`). Credits της δοκιμής: δεν μετρήθηκαν (μέτρηση = κλήση στο ElevenLabs).
  - Σχόλια του owner: (1) το orb «κουνιέται πολύ γρήγορα, σαν να πάει να σπάσει»· ίσως καλύτερα να μην υπάρχει καθόλου· (2) όσο μιλά, η συνομιλία είναι πιο πάνω και πρέπει να ανέβει για να δει το κείμενο να γράφεται· (3) οι πηγές πετιούνται «χύμα» πριν από την απάντηση.
  - Αιτία των (2) και (3): το `textReveal` κρατά όλο το κείμενο στη σελίδα (διάφανο, για τον αναγνώστη οθόνης), άρα το μήνυμα έχει από την αρχή το τελικό ύψος· το `MessageList` κατεβαίνει στο τέλος σε κάθε ενημέρωση, και στο τέλος είναι οι πηγές, που δεν κρύβονται. Οι λέξεις εμφανίζονται πιο πάνω, έξω από την οθόνη.
  - **Απόφαση του owner (15-12, 11:50): χωρίς orb, φωνή μέσα στη συνομιλία** (όπως η προεπιλογή του ChatGPT από 25-11-2025). Να είναι «άρτια, εντυπωσιακή και πολύ λειτουργική»· κατευθείαν κώδικας, χωρίς mockup. Ο κώδικας του orb φυλάχτηκε στο `~/Documents/ergohub-voice-eval/p6-orb-rejected/` (patch και tgz) και αφαιρέθηκε από το δέντρο· δεν επανέρχεται.
  - **P6β (νέο):** (α) χωρίς orb· η μπάρα κρατά γραμμή και κουμπιά, και όσο ακούει το μικρόφωνο μια μικρή λάιμ κουκκίδα αλλάζει αργά φωτεινότητα (ακίνητη με reduced motion)· (β) ό,τι δεν έχει ειπωθεί, και οι πηγές και οι κάρτες του μηνύματος, βγαίνουν από τη διάταξη χωρίς να βγουν από το accessibility tree (μοτίβο visually hidden), ώστε το μήνυμα να μεγαλώνει όσο λέγεται· πηγές και κάρτες εμφανίζονται στο τέλος με σύντομο fade· (γ) η οθόνη ακολουθεί τη φωνή: η γραμμή που λέγεται μένει περίπου στο πρώτο τρίτο του πάνελ, με ομαλή κύλιση· αν ο χρήστης ανέβει, σταματά και εμφανίζεται «Ακολούθησε τη φωνή». Όλα μέσα στο `voice/`: με το (β) το τέλος της λίστας είναι ήδη η γραμμή που λέγεται, άρα το `MessageList.tsx` δεν χρειάζεται αλλαγή.
- **Έγινε (P6β, 15-12, 12:00–13:30):** η φωνή μέσα στη συνομιλία, χωρίς orb. Αλλαγές μόνο στο `frontend/src/voice/`· τα `MessageList.tsx`, `AssistantPanel.tsx` και το T1 δεν άλλαξαν. Καμία κλήση στο ElevenLabs από την session, credits 0.
  - Μπάρα: γραμμή κατάστασης και κουμπιά. Όσο ακούει το μικρόφωνο, μια λάιμ κουκκίδα αλλάζει αργά φωτεινότητα (1,6 s, μόνο CSS)· με reduced motion μένει ακίνητη.
  - Η απάντηση μεγαλώνει όσο λέγεται (`sync/textReveal.ts`): ό,τι δεν έχει ειπωθεί, μαζί με πηγές και κάρτες, βγαίνει από τη διάταξη αλλά μένει στο accessibility tree. Όταν ειπωθεί όλο το κείμενο, οι πηγές και οι κάρτες μπαίνουν με fade 200 ms σε διαδοχή. Αυτό γίνεται την ώρα που η φωνή λέει τη φράση για τις πηγές ή διαβάζει την κάρτα, όχι μετά από αυτή. Σε διακοπή, barge-in, σφάλμα ή κλείσιμο φαίνονται αμέσως όλα.
  - Η οθόνη ακολουθεί (νέο `sync/scrollFollow.ts`): η γραμμή που λέγεται μένει στο πρώτο τρίτο. Με τροχό, αφή, πλήκτρα ή scrollbar προς τα πάνω σταματά και εμφανίζεται το «Ακολούθησε τη φωνή»· ξαναρχίζει με το κουμπί ή όταν ο χρήστης κατέβει ως τη γραμμή.
  - Έλεγχος σε πραγματικό Chromium με ψεύτικο ήχο, απάντηση και STT (υπολογιστής, κινητό 390 px, reduced motion): θέση της γραμμής 0,33 του ύψους, κύλιση έως 4 px ανά καρέ, καμία κίνηση προς τα πάνω, 0 σφάλματα στην κονσόλα. axe (WCAG 2.1 AA) χωρίς ευρήματα στην ομιλία, στο ξεκόλλημα και στις πηγές.
  - Ο έλεγχος πληκτρολογίου βρήκε ένα λάθος, που διορθώθηκε: με focus σε κρυμμένη πηγή εμφανιζόταν όλη η απάντηση, αλλά η πηγή έμενε έξω από την οθόνη.
  - Επαλήθευση: 1.361 tests, όλα πέρασαν· `lint` και `typecheck` καθαρά· guard 7 PASS. Με κλειστό flag: 26 αρχεία, `index-BhJOlc67.css` με το sha256 της baseline, κανένα ίχνος φωνής. Με ανοιχτό flag το `VoiceLayer` είναι 50,94 kB JS (20,25 gzip) και 4,49 kB CSS· στο P5 ήταν 44,53 (17,83) και 3,46.
  - Δοκιμή του owner στο :5174 (15-12): όλα δουλεύουν, κανένα εύρημα.
  - Commits (15-12, 18:20): `c2e409b` (κουκκίδα ακρόασης) και `21360a4` (η απάντηση μεγαλώνει, η οθόνη ακολουθεί). Κάθε commit περνά `typecheck`, `lint` και τα tests του `voice/` (438 και 489)· guard 7 PASS πριν από το καθένα. Ο κώδικας στο `21360a4` είναι ίδιος, αρχείο προς αρχείο, με αυτόν που δοκίμασε ο owner.
  - Δεν έχουν δοκιμαστεί: Safari, Firefox και πραγματικό κινητό με το P6β.
- **Έγινε (P6, μέρος 2, 15-12, 21:30–22:45):** ο βοηθός στήνεται μία φορά πάνω από τις σελίδες, στο νέο `layouts/SignedInLayout.tsx`. Απόφαση του owner: καλύπτει και τις δημόσιες σελίδες. Καμία κλήση στο ElevenLabs, credits 0.
  - **Μέσα στο layout:** `/admin/*`, `/client/*`, `/freelancer/*`, `/account/*`, `/talent`, `/freelancers/:username`, `/jobs`, `/jobs/:id`, `/how-it-works`, `/help/sign-in` και όλα τα `/policies`. **Έξω:** `/` (έχει δικό του launcher), `/login`, `/register`, `/pending`, `/oauth/complete`, η επαναφορά κωδικού και το 404. Εκεί η φωνή κόβεται.
  - Ο βοηθός εμφανίζεται μόνο σε εγκεκριμένο λογαριασμό (`isVerified` στο token), αλλιώς θα έβγαινε και στη σελίδα αναμονής έγκρισης. Ο επισκέπτης βλέπει τις δημόσιες σελίδες όπως πριν.
  - **Sign out:** το `forgetUser()` στέλνει το event `ergohub.signed-out`, γιατί το `storage` φτάνει μόνο στις άλλες καρτέλες. Φωνή, μικρόφωνο και απάντηση κόβονται αμέσως, χωρίς αναμονή για τον server. Άλλος χρήστης σημαίνει νέο `key`, άρα κλειστός βοηθός χωρίς την προηγούμενη συνομιλία.
  - **Κινητό, προσθήκη έξω από την αρχική πρόταση:** το panel καλύπτει σχεδόν όλη την οθόνη και πλέον επιζεί στην αλλαγή σελίδας, οπότε το πάτημα σε πηγή θα έμοιαζε να μην κάνει τίποτα. Σε οθόνη έως 767 px το panel κλείνει όταν ένας σύνδεσμός του ανοίγει σελίδα (`AssistantPanel.tsx`, `AssistantLauncher.tsx`)· η απάντηση συνεχίζει και το focus πάει στη σελίδα.
  - **Μένει ανοιχτό:** με ανοιχτή φωνή σε κινητό το panel δεν κλείνει, γιατί θα έκοβε τη φωνή, άρα σκεπάζει τη σελίδα της πηγής. Λύνεται με τη συμπαγή μπάρα του §7, που δεν υπάρχει ακόμη.
  - Το panel και το event αλλάζουν και το γραπτό chat, άρα ισχύουν και με κλειστό flag. Το T1 με το snapshot του και το `useAssistant.ts` δεν άλλαξαν. Ο guard δέχεται πέντε ακόμη υπάρχοντα αρχεία και δύο νέα (§9).
  - Επαλήθευση: 1.413 tests, όλα πέρασαν (52 νέα)· `lint` και `typecheck` καθαρά· guard 7 PASS. Με κλειστό flag: 26 αρχεία, `index-BhJOlc67.css` με το sha256 της baseline, κανένα ίχνος φωνής.
  - Έλεγχος σε πραγματικό Chromium στο :5174, με αληθινό sign in και ψεύτικο ήχο, απάντηση και STT, σε 1280 και 390 px: η φωνή συνεχίζει σε πέντε σελίδες και στο Back, το μικρόφωνο μένει ανοιχτό, η πηγή ανοίγει στην παράγραφό της, το sign out κόβει τη φωνή σε 12 ms με τον server να αργεί 4 s, και ο επόμενος χρήστης δεν βλέπει τίποτα από τον προηγούμενο. Το κουμπί δεν σκεπάζει σύνδεσμο ή κουμπί στο τέλος των 9 σελίδων που ελέγχθηκαν. 0 σφάλματα στην κονσόλα. Οι έλεγχοι γραπτού chat και διάταξης πέρασαν και στο build με κλειστό flag.
  - Δεν έχουν δοκιμαστεί: Safari, Firefox, πραγματικό κινητό και πραγματική φωνή (η δοκιμή του owner).
  - Commits (15-12, 23:00, με έγκριση, χωρίς push): `0458005` (ο βοηθός πάνω από τις σελίδες) και `9173218` (το panel κάνει χώρο στο κινητό). Στο πρώτο: 716 tests στους φακέλους που άγγιξε. Στο δεύτερο: όλο το suite, 1.413. `typecheck`, `lint` και guard 7 PASS και στα δύο.
  - Για τη δοκιμή: φωνή έχουν μόνο όσοι είναι στο `APP_VOICE_ALLOWED_USERS` (`voice-smoke`, `orizon_metaforiki`, `kyma_sailing`), δηλαδή κανένας freelancer ή admin. Ο `kyma_sailing` έφτασε στις 15-12 το όριο των 2.000 χαρακτήρων και στον `orizon_metaforiki` έμεναν 792. Τα όρια μηδενίζονται στις 00:00 ώρα Ελλάδας ή όταν ξεκινά ξανά ο backend. Αν μπουν freelancer και admin στη λίστα, ξαναφτιάχνεται το container του backend, με δικό του GO.
- **Επόμενο:** δοκιμή του owner στο :5174 για το μέρος 2. Μετά P7.
  - Σε κάθε build με κλειστό flag ισχύει ο έλεγχος του P4α: 26 αρχεία, ίδιο sha256 στο CSS, κανένα ίχνος φωνής. Καμία λέξη που είναι και κλάση του Tailwind σε `.ts(x)`· στυλ της φωνής μόνο σε `voice/*.css`.
  - **Ανοιχτά από το P4δ, για τον owner:** η καθυστέρηση του πρώτου request της μέρας (2,2 s, στον backend, έξω από το `voice/`)· οι προτάσεις με αριθμούς διαρκούν έως 1,64 φορές την εκτίμηση (χωρίς ορατή επίπτωση).
  - **Ανοιχτά για τον owner:** το ημερήσιο όριο στα STT tokens· η ακρόαση του `p2d-smoke.wav`· το 429 του ElevenLabs, που μένει `VOICE_UNAVAILABLE` (P2β)· το `scrollTop` του hero (στοιχείο 1 στο P3β).
  - **Ανοιχτό για τον owner, εκτός `feature/voice-mode`: η ροή του κειμένου χωρίς φωνή.** Θέλει μέτρηση στο :3020 με χρόνο ανά SSE event (ένα μήνυμα στον βοηθό, που γράφει μία συνομιλία στη βάση του demo και πρέπει να καθαριστεί μετά). Η διόρθωση πιθανότατα είναι στο `assistant/` ή στο proxy: το `assistant/` το προστατεύει ο guard, και στο `Freelance` υπάρχει uncommitted δουλειά άλλων sessions εκεί. Άρα γίνεται χωριστά, με δικό της GO. Επηρεάζει και τη φωνή: αν το κείμενο φτάνει όλο στο τέλος, ο πρώτος ήχος αργεί το ίδιο.
  - Η κανονικοποίηση για το TTS μπήκε στο P4β, στον speech renderer (§10, «Lexicon προφοράς»), και αλλάζει μόνο το κείμενο που λέγεται. Το κείμενο στην οθόνη μένει ίδιο. Ο backend στέλνει το κείμενο όπως το παίρνει.
- **GO σε ισχύ:** κανένα μετά τα commits του P6. Το P7 θέλει ξεχωριστό GO.
- **Baseline στο `a510cf3`:**
  - frontend: `npm ci` 485 πακέτα, ίδιο lockfile· `vitest run` 100 αρχεία, 865 tests, όλα πέρασαν· `lint` χωρίς μηνύματα· `typecheck` καθαρό· `build` OK. Το `npm audit` αναφέρει 12 ευπάθειες που υπάρχουν ήδη στη βάση· δεν τις αγγίζουμε σε αυτό το feature.
  - backend: `./mvnw -B test` 1601 tests, 0 failures, 0 errors, 0 skipped, 2:36, BUILD SUCCESS. Κανένα container των Testcontainers δεν έμεινε μετά.
  - `dist/`: 26 αρχεία, καμία αναφορά φωνής, κανένα μοτίβο κλειδιού. CSS `assets/index-BhJOlc67.css`, sha256 `e3bf1ff28b3362a25a47bfbfe24453b3431e350e2c4784103a8a813b4187ae09`. Δεύτερο build έβγαλε ίδια hashes και στα 26 αρχεία, άρα το build είναι ντετερμινιστικό και η σύγκριση του P4 έχει νόημα. Manifest: `tools/voice-baseline/a510cf3-dist.sha256`.
- **Αμετάβλητα (έλεγχος 13-12, 19:13, μετά το P3α):** `Freelance` HEAD `49825da`, ergohub-mcp `399c017`, `Freelance-rag` `b49987b`. Τα 6 containers του :3020 τρέχουν 18 ώρες, χωρίς restart. Το :3010 δεν το άγγιξα.
- **Credits:** S = 2.225 (P1β: TTS 354, STT 69· P1γ: TTS 372· P2δ: TTS 17, token 0· P3α, P3β, P4α, P4β, P4γ: 0· P4δ: TTS 310· P5: STT και TTS 1.103). Υπόλοιπο 37.775 / 40.000, από το `/v1/user/subscription` στις 15-12, 10:36. Στο P5 το TTS κόστισε ≈0,21 credits ανά χαρακτήρα (426 για 1.996 χαρακτήρες), ενώ το όριο του backend μετρά 1 προς 1. Πριν από το P2δ το `/v1/user/subscription` έδειχνε ήδη 39.205, άρα η καθυστέρηση του P1γ είχε καλυφθεί. Το P1 έκλεισε με 1.705 κάτω από το ταβάνι των 2.500, και το P2 με 83 κάτω από το ταβάνι των 100.

**P2δ: εντολές του stack (GO 13-12· έτρεξαν 13-12, και το barge-in άλλαξε με GO).** Χωρίς build εικόνας: το jar του worktree τρέχει στο τοπικό `eclipse-temurin:21-jdk`, με `pgvector` (για το V18) και `pgsty/minio` (το `ApplicationController` φτιάχνει το bucket στην εκκίνηση), όλα ήδη τοπικά. Postgres και MinIO χωρίς port στον host. Το mail πάει στο 127.0.0.1:1 του container, άρα δεν φεύγει. Ο κατάλογος `$VS` είναι έξω από το repo και το scratchpad, ώστε να τον βρει και άλλη session για teardown. Στο βήμα 1 το env file της φωνής δεν μπαίνει στο container.

```bash
VS=/home/papadooo/.cache/ergohub-voice-stack      # stack secrets, jar, token; removed at teardown
cd /home/papadooo/Downloads/GitHub/Freelance-voice
./mvnw -B -q package -DskipTests
install -d -m 700 "$VS"; umask 077
cp target/backend-0.0.1-SNAPSHOT.jar "$VS/backend.jar"

# generated per stack, never printed
DB=$(openssl rand -hex 24); MINIO=$(openssl rand -hex 24)
printf 'POSTGRES_DB=freelancer_db\nPOSTGRES_USER=freelancer_user\nPOSTGRES_PASSWORD=%s\n' "$DB" > "$VS/db.env"
printf 'MINIO_ROOT_USER=ergohub-voice\nMINIO_ROOT_PASSWORD=%s\n' "$MINIO" > "$VS/minio.env"
cat > "$VS/backend.env" <<EOF
SPRING_DATASOURCE_URL=jdbc:postgresql://ergohub-voice-db:5432/freelancer_db
SPRING_DATASOURCE_PASSWORD=$DB
JWT_SECRET=$(openssl rand -hex 32)
MINIO_ENDPOINT=http://ergohub-voice-minio:9000
MINIO_ACCESS_KEY=ergohub-voice
MINIO_SECRET_KEY=$MINIO
SPRING_MAIL_HOST=127.0.0.1
SPRING_MAIL_PORT=1
KNOWLEDGE_ENABLED=false
APP_ASSISTANT_SWEEP_CRON=-
APP_ASSISTANT_RETENTION_CRON=-
APP_SESSION_PURGE_CRON=-
APP_EXPIRY_CRON=-
APP_CHAT_UNREAD_EMAIL_CRON=-
KNOWLEDGE_LOG_RETENTION_CRON=-
APP_VOICE_ENABLED=true
APP_VOICE_ALLOWED_USERS=voice-smoke
APP_VOICE_DRY_RUN=true
EOF

docker network create --label ergohub.stack=voice ergohub-voice
docker volume create --label ergohub.stack=voice ergohub-voice-pg
docker run -d --name ergohub-voice-db --label ergohub.stack=voice --network ergohub-voice \
  --env-file "$VS/db.env" -v ergohub-voice-pg:/var/lib/postgresql/data pgvector/pgvector:0.8.7-pg15-bookworm
docker run -d --name ergohub-voice-minio --label ergohub.stack=voice --network ergohub-voice \
  --env-file "$VS/minio.env" pgsty/minio:latest minio server /data
# wait until: docker exec ergohub-voice-db pg_isready -U freelancer_user -d freelancer_db
docker run -d --name ergohub-voice-backend --label ergohub.stack=voice --network ergohub-voice \
  -p 127.0.0.1:8099:8080 --user "$(id -u):$(id -g)" -w /tmp \
  --env-file "$VS/backend.env" -v "$VS/backend.jar:/app/app.jar:ro" \
  eclipse-temurin:21-jdk java -jar /app/app.jar
# wait until: docker logs ergohub-voice-backend 2>&1 | grep -q 'Started '
docker exec ergohub-voice-db psql -U freelancer_user -d freelancer_db -Atc \
  "select max(version::int) from flyway_schema_history where success"             # 33

# test user through the app; approval by SQL as in scripts/dev/demo.py (an empty DB has no admin)
openssl rand -hex 16 > "$VS/user-pass"
jq -n --rawfile p "$VS/user-pass" \
  '{username:"voice-smoke",email:"voice-smoke@ergohub.local",password:($p|rtrimstr("\n")),role:"CLIENT"}' \
  | curl -s -o /dev/null -w '%{http_code}\n' -H 'Content-Type: application/json' \
      --data-binary @- http://127.0.0.1:8099/api/register                          # 201
docker exec ergohub-voice-db psql -U freelancer_user -d freelancer_db -Atc \
  "update users set is_verified = true where username = 'voice-smoke'"           # UPDATE 1
jq -n --rawfile p "$VS/user-pass" '{username:"voice-smoke",password:($p|rtrimstr("\n"))}' \
  | curl -s -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:8099/api/login \
  | jq -r .token > "$VS/token"

# zero-cost checks (dry-run, no key in the container)
H="Authorization: Bearer $(cat "$VS/token")"; U=http://127.0.0.1:8099/api/voice
curl -s -o /dev/null -w '%{http_code}\n' "$U/config"                              # refused without a token
curl -s -H "$H" "$U/config" | jq 'keys'                                           # no key, voice ID or models
curl -s -X POST -H "$H" "$U/stt-token" | jq '{keys: keys, dryRun: (.token|startswith("dry-run-"))}'
curl -s -D - -o /dev/null -X POST -H "$H" -H 'Content-Type: application/json' \
  -d '{"text":"Δοκιμή χωρίς χρέωση.","purpose":"answer"}' "$U/speech" | grep -iE '^(HTTP|x-voice)'
# barge-in on real Tomcat. Dry-run writes the 240 KB of 5 s at once (audio time, not wall time), so a plain
# curl gets it all before any cut (13-12: curl=0, nothing tested). The client must stall instead: small
# receive buffer, straight to the container (no docker-proxy buffer), read 4 KB, wait 1 s, close with RST
docker logs ergohub-voice-backend 2>&1 | grep -cE 'ERROR|Exception'                 # 0
IP=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' ergohub-voice-backend)
/usr/bin/python3 -I tools/voice-eval/barge_in.py "$IP" 8080 "$VS/token"             # status 200, first_read ≤ 4096
docker logs ergohub-voice-backend 2>&1 | grep -c 'chars=100 dryRun=true code=OK'   # 0: the copy stopped early
docker logs ergohub-voice-backend 2>&1 | grep -cE 'ERROR|Exception'                 # still 0
docker exec ergohub-voice-backend jcmd 1 Thread.print | grep -cE 'speakSilence|VoiceController'   # 0: no stuck thread
docker logs ergohub-voice-backend 2>&1 | grep -ciE 'smtp|MailException'           # 0

# step 2 only, with its own GO: recreate the backend alone with the voice env file, dry-run off
docker rm -f ergohub-voice-backend
sed -i 's/^APP_VOICE_DRY_RUN=true$/APP_VOICE_DRY_RUN=false/' "$VS/backend.env"
docker run -d --name ergohub-voice-backend --label ergohub.stack=voice --network ergohub-voice \
  -p 127.0.0.1:8099:8080 --user "$(id -u):$(id -g)" -w /tmp \
  --env-file "$VS/backend.env" -v "$VS/backend.jar:/app/app.jar:ro" \
  -v "$HOME/.config/ergohub-voice/env:/run/voice/env:ro" \
  -e 'SPRING_CONFIG_IMPORT=file:/run/voice/env[.properties]' \
  eclipse-temurin:21-jdk java -jar /app/app.jar
# wait for 'Started ' with no "key or voice ID is missing" WARN; neither value may appear in the logs
VE=$HOME/.config/ergohub-voice/env
docker logs ergohub-voice-backend 2>&1 | grep -cF -f <(sed -n 's/^ELEVENLABS_\(API_KEY\|VOICE_ID\)=//p' "$VE")   # 0
# free balance read before and after; the key goes to curl on stdin, never on argv
printf 'xi-api-key: %s\n' "$(sed -n 's/^ELEVENLABS_API_KEY=//p' "$VE")" \
  | curl -s -H @- https://api.elevenlabs.io/v1/user/subscription | jq -c '{character_count, character_limit}'
curl -s -X POST -H "$H" "$U/stt-token" | jq -c '{keys: keys, tokenLen: (.token|length), dryRun: (.token|startswith("dry-run-"))}'
curl -s -o "$VS/p2d.pcm" -w 'ttfb=%{time_starttransfer}s bytes=%{size_download}\n' -X POST -H "$H" \
  -H 'Content-Type: application/json' "$U/speech" \
  -d '{"text":"Καλησπέρα από το Έργο Χαμπ. Η συνάντησή σας είναι στις επτά παρά τέταρτο το απόγευμα.","purpose":"answer"}'

# teardown: only these names
docker rm -f -v ergohub-voice-backend ergohub-voice-minio ergohub-voice-db
docker volume rm ergohub-voice-pg && docker network rm ergohub-voice && rm -rf "$VS"
```

---

## 1. Read-only audit

Όλα τα παρακάτω βγήκαν με `git show`/`git grep` πάνω στο `a510cf3`.

### Frontend
- **`hooks/useAssistant.ts`:**
  - επιστρέφει `messages`, `status` (`idle|thinking|streaming|error`), `pending`, `send(text)`, `stop()`, `retry()`, `confirm(id, approve)`·
  - μετά από confirm ξεκινά νέα απάντηση με `afterAction`.
- **`api/assistant.ts`:**
  - το `streamChat` κάνει POST στο `/assistant/chat` (SSE) με body `{conversation_id, message, after_action, route_hint, locale:'el'}`·
  - το `confirmAction` καλεί το `/assistant/confirm`.
- **`components/assistant/AssistantPanel.tsx`:**
  - `text`/`setText` στη γραμμή 71 και ref του textarea στη 72·
  - Esc που κλείνει το panel στις 129–131·
  - `<MessageList>` στη 247, `<form>` στη 282, `<textarea>` στη 293·
  - panel `bg-night rounded-[22px]`, πλάτος 400 px σε desktop.
- **`ConfirmCard.tsx:41`:** `<section aria-label={action.title} className="rounded-[14px] border border-lime/40 bg-night-2 p-3">`. Περιέχει `<dl>` με τις παραμέτρους, αντίστροφη μέτρηση με `role=status` και τα κουμπιά «Επιβεβαίωση» και «Ακύρωση».
- **Launcher:** υπάρχει στο `layouts/RoleShell.tsx:47` και στο `pages/public/Landing.tsx:268`. Τον βοηθό τον χρησιμοποιούν και επισκέπτες.
- **Design system:**
  - χρώματα στο `styles/tokens.css`: bg `#f3f0ea`, surface `#fff`, ink `#141210`, accent `#ff6b35`, lime `#d7f25c`, night `#141210`/`#2a2622`, night-ink `#cfc9c0`/`#9d968c`·
  - γραμματοσειρές Commissioner και Inter, radii 14/20/24/pill.
- **Tailwind v4 με αυτόματο source detection** (`styles/app.css`, γραμμές 3–6). Κάθε utility class σε αρχείο `.tsx` μπαίνει στο CSS, ακόμη και με κλειστό flag. Γι' αυτό:
  - τα styles της φωνής ζουν στο `voice/voice.css`, που φορτώνεται μόνο από το lazy chunk·
  - τα slots στο `AssistantPanel.tsx` δεν προσθέτουν νέες utility classes.
- **WebSocket:** το μόνο του frontend είναι το `hooks/useChatSocket.ts`, για το chat. Οι έλεγχοι της φωνής μετρούν μόνο WebSocket προς το `elevenlabs.io`.
- **Ονομασίες:** το όνομα `assistantDock` υπάρχει ήδη, γι' αυτό η φωνητική μπάρα λέγεται `VoiceBar`.
- **Εργαλεία:**
  - React 19, Vite 8, Vitest 5 (jsdom), ESLint 9 με typescript-eslint 8, TS 5.9·
  - Playwright 1.65, που έχει `page.routeWebSocket`·
  - scripts `build`, `test`, `lint`, `typecheck`, `e2e`, χωρίς `prepare` και χωρίς `postinstall`.
- **E2E:** το `playwright.config.ts` έχει προεπιλογή `http://localhost:3010`, άρα κάθε εκτέλεση E2E ορίζει `E2E_BASE_URL`.
- **Proxy:** το `vite.config.ts` διαβάζει `API_PROXY_TARGET` (προεπιλογή :8088) και `ASSISTANT_PROXY_TARGET` (προεπιλογή :8090), σε dev και σε preview.

### Βοηθός (Python, δεν αλλάζει)
- **SSE events:**
  - `conversation`, `text{delta}`, `done`, `error{code,message}`·
  - `tool_start{id,name,title}`, `tool_result{id,status,summary,entities}`·
  - `citations{items[{slug,version,clauseId,title,url}],dropped,uncited}`·
  - `confirm{id,tool,title,params[{label,value}],expires_at}`.
- **Ροή μιας ερώτησης:**
  1. JWT prefilter.
  2. `whoami` μέσω MCP.
  3. `out_of_scope_reply`, πριν από το μοντέλο.
  4. Claude και εργαλεία MCP. Τα εργαλεία εγγραφής γίνονται pending κάρτες.
- **Ροή του `/assistant/confirm`:**
  1. Νέος έλεγχος ταυτότητας.
  2. Claim της ενέργειας.
  3. `is_allowed(tool, role)` με βάση το `tool_policy.json`.
  4. Κλήση MCP.
  5. Audit.
  6. Follow-up απάντηση (`after_action`).
- **Citations:**
  - βγαίνουν μόνο από `search_knowledge`/`get_policy`·
  - τα clause IDs ταιριάζουν στο `\b[A-Z][A-Z0-9]{1,7}-\d+(?:\.\d+)*\b` και τα help IDs έχουν μορφή σαν `H-CLI-PRJ-1`·
  - όταν δεν βρει τίποτα, ο βοηθός απαντά «Δεν το βρήκα στα κείμενα του ErgoHub.».
- **`titles.py`:** το `set_user_approval` φαίνεται ως «Αλλαγή έγκρισης χρήστη», με ετικέτες «Χρήστης», «Έγκριση», «Αιτιολογία» και «Κωδικός …».

### Backend (Spring Boot 3.4)
- **`SecurityConfig`:** έχει `.anyRequest().authenticated()`, άρα το `/api/voice/**` θέλει JWT χωρίς καμία αλλαγή.
- **`GlobalExceptionHandler`:**
  - δίνει 404 ProblemDetail για άγνωστο URL και έχει catch-all για `Exception`·
  - τα σφάλματα της φωνής τα πιάνει τοπικό `@ExceptionHandler` στον δικό της controller, οπότε ο global handler και το `ErrorCode` δεν αλλάζουν.
- **Μοτίβα για επαναχρησιμοποίηση:**
  - `KnowledgeProperties` + `KnowledgeConfig`·
  - `@ConditionalOnProperty`, όπως στο `ChatClusterConfig`·
  - `RequestRateLimiter(max, window, clock)` και `@AuthenticationPrincipal User`·
  - stub με JDK `HttpServer`, όπως στο `KnowledgeIngestionClientTest`·
  - `ApiTestBase` (`createUser`, `tokenFor`, `bearer`) και `MutableClock`.
- **Tests:**
  - το surefire τρέχει και τα `*IT.java`·
  - δεν υπάρχει `src/test/resources`·
  - τα mail ITs χρησιμοποιούν `@MockitoBean` και τα Postgres ITs σηκώνουν δικά τους containers με Testcontainers.

  Τα backend tests δεν φτάνουν ποτέ στο :3020.
- **Streaming:** δεν υπάρχει `StreamingResponseBody`. Το TTS stream γράφεται σύγχρονα στο `HttpServletResponse`, με flush ανά chunk. Έτσι δεν χρειάζεται async dispatch, που θα ήθελε αλλαγή στο `SecurityConfig`.
- **`application.properties`:** δεν έχει `spring.config.import`. Έχει `knowledge.enabled=false` και datasource `postgres-service:5432`.
- **`docker/Dockerfile.backend`:** έχει μόνο `ENTRYPOINT ["java", "-jar", "app.jar"]`, χωρίς `USER`, άρα τρέχει ως root.
- **`knowledge_query_log`** (`query`, `result_ids`, `scores`, `role`, `latency_ms`): στο P7 συγκρίνουμε τα passages με SELECT στη βάση του απομονωμένου stack.

### Υποδομή
- **nginx:** `docker/nginx.conf`, `frontend/nginx-k8s.conf`, `kubernetes/nginx-configmap.yml`, `kubernetes/nginx-k8s.conf`, `nginx-config-fix.yaml`.
  - Κανένα δεν έχει CSP ή Permissions-Policy, άρα μικρόφωνο και `wss://api.elevenlabs.io` δουλεύουν χωρίς αλλαγή.
  - Το `/api/` κάνει buffering, γι' αυτό η απάντηση TTS στέλνει `X-Accel-Buffering: no`.
- **Δεύτερο backend στην ίδια βάση:** θα έτρεχε έξι cron jobs. Με `knowledge.enabled=true` θα έκανε και startup ingest (`/v1/ingest`), δηλαδή reindex. Γι' αυτό κάθε τοπικό backend της φωνής έχει δική του βάση (§15).
- **ElevenLabs MCP:** είναι ρυθμισμένο global (`~/.claude.json`) και αποτυγχάνει με CONNECTION_CLOSED, γιατί λείπει το `~/.config/elevenlabs/api_key`. Το αφήνουμε έτσι. **Το κλειδί του feature δεν μπαίνει ποτέ σε εκείνο το αρχείο**, γιατί θα ενεργοποιούσε το global MCP με όλα τα εργαλεία του.
- **Git:**
  - το `Freelance` είναι στο `redesign` (`49825da`), με αλλαγές άλλης session·
  - υπάρχουν τα worktrees `Freelance` και `Freelance-rag` (`b49987b`)·
  - το `../Freelance-voice` και το `feature/voice-mode` δεν υπάρχουν.
- **Θύρες:** το seed (:3020) κρατά τις 3020, 8098, 5450, 8041, 8042, 9012 και 9013. Ελεύθερες είναι οι 8099, 5174, 8091 και 8092.
- **Build:**
  - ο Maven wrapper 3.3.2 (`only-script`) κατεβάζει στο `~/.m2`, όχι μέσα στο worktree·
  - το `.gitignore` καλύπτει `target/`, `frontend/node_modules/`, `frontend/dist/`, `.env` και `*.env`.

**Συμπέρασμα:** η φωνή χτίζεται ως καθαρό πρόσθετο. Αλλάζουν μόνο:
- ένα νέο Java package·
- ένας νέος φάκελος `frontend/src/voice/`·
- τέσσερα αρχεία του frontend, με μικρές αλλαγές πίσω από flag·
- νέες γραμμές `app.voice.*`.

Τίποτα δεν αλλάζει σε `assistant/`, `knowledge/`, ergohub-mcp, migrations, nginx, `docker/` και `kubernetes/`.

## 2. ElevenLabs MCP

- **Στο runtime, ποτέ MCP.**
  - Το backend μιλά με το REST API: TTS stream, single-use tokens και ανάγνωση υπολοίπου.
  - Ο browser ανοίγει το WebSocket του STT κατευθείαν στο ElevenLabs, με single-use token.
  - Δεν μπαίνει κανένα SDK και καμία νέα εξάρτηση, ούτε στο npm ούτε στο Maven.
- **Στην ανάπτυξη, δεν χρησιμοποιείται.** Τις μετρήσεις τις κάνουν μικρά scripts στο `tools/voice-eval/`, που:
  1. στέλνουν τα ίδια requests κάθε φορά·
  2. δείχνουν πρώτα το κόστος σε credits (`--dry-run`) και σταματούν μόνα τους με τους κανόνες του §5α·
  3. δεν δίνουν πρόσβαση σε cloning, agents, κλήσεις ή upload ήχου.
- **Δεν αγγίζουμε τις ρυθμίσεις:** δεν εγκαθιστώ, δεν ενεργοποιώ και δεν απενεργοποιώ τίποτα. Ούτε `.mcp.json`, ούτε `disabledMcpServers`, ούτε αλλαγή στο global config.
- **Dev-only MCP:** μπορεί να έρθει μόνο ως ξεχωριστή απόφαση (#7), με δικό του restricted key, και ποτέ αυτόματα.

## 3. Runtime αρχιτεκτονική

```
Browser · AssistantPanel (το ίδιο panel)
  πληκτρολόγιο ─────────────────────────┐
                                        ▼
  μικρόφωνο → AudioWorklet → gate → useAssistant.send(text) ── ίδια κλήση με το πληκτρολόγιο
   PCM16 16 kHz      ▲                  │
   WebSocket         │ partial/committed│  POST /assistant/chat (SSE) ──► βοηθός, ΑΜΕΤΑΒΛΗΤΟΣ:
   (single-use token)│                  │                                 JWT → whoami → scope guard
        ▼            │                  ▼                                 → Claude → ergohub-mcp
  ElevenLabs Scribe realtime     MessageList / ConfirmCard                 (RAG, εργαλεία, κάρτες, audit)
                                 (ίδιο rendering)
                                        │ μόνο ανάγνωση
                                        ▼
                         speech renderer → προτάσεις
                                        │
  ηχείο ◄── Web Audio ουρά ◄── PCM 24 kHz ◄── POST /api/voice/speech ──► Spring (κλειδί και voice ID μόνο εδώ)
                                                                          → ElevenLabs TTS stream (Stefanos)
```

1. **Ένας βοηθός.** Η φωνή προσθέτει μόνο δύο πράγματα: έναν άλλον τρόπο να γραφτεί το ίδιο `message`, και έναν παρατηρητή που διαβάζει την απάντηση και τη λέει.
2. **Ίδιο request.** Η μεταγραφή περνά από το ίδιο `send()` με το ίδιο body. Η φωνή δεν προσθέτει πεδία στο request.
3. **Το στρώμα της φωνής δεν έχει `confirm`.**
   - Παίρνει μόνο `Readonly<Pick<UseAssistant,'messages'|'status'|'pending'|'send'|'stop'>>`.
   - Το ESLint απαγορεύει στο `src/voice/**` να κάνει import το `api/assistant` και το `useAssistant`.
4. **Κλειδί και voice ID μόνο στον server.**
   - Το Spring τα διαβάζει από `app.voice.api-key=${ELEVENLABS_API_KEY:}` και `app.voice.voice-id=${ELEVENLABS_VOICE_ID:}`.
   - Στα containers, το env file γίνεται mount read-only και φορτώνεται με `SPRING_CONFIG_IMPORT=optional:file:/run/secrets/ergohub-voice.env[.properties]`. Έτσι οι τιμές δεν φαίνονται στο `docker inspect`.
   - Το voice ID δεν εμφανίζεται ποτέ σε απάντηση ή στο bundle.
   - Ο browser παίρνει μόνο single-use token για STT: ισχύει 15 λεπτά, για μία συνεδρία έως 90 s.
5. **STT κατευθείαν από τον browser στο ElevenLabs.**
   - Γλιτώνουμε ένα hop.
   - Δεν χρειάζεται WebSocket server στο Spring, που θα ήθελε async, αλλαγές στο SecurityConfig και upgrade στο nginx.
   - Το κόστος: ο browser μιλά με τρίτο domain.
   - Το token φέρνεται μόλις ανοίξει το voice mode. Ένα pre-roll buffer κρατά την αρχή της φράσης όσο ανοίγει το WebSocket.
6. **TTS μέσω Spring, με HTTP streaming και ένα request ανά πρόταση.**
   - Ο server μετρά χαρακτήρες και credits, εφαρμόζει όρια, διαλέγει μοντέλο και κρατά metadata στα logs.
   - Ένα token `tts_websocket` στον browser θα επέτρεπε απεριόριστο κείμενο για 15 λεπτά.
7. **Αν αποτύχει το ElevenLabs, μένει το κείμενο.** Κάθε σφάλμα της φωνής δείχνει μήνυμα στη μπάρα και σταματά τον ήχο. Ο βοηθός δεν επηρεάζεται.
8. **Τρεις διακόπτες, όλοι κλειστοί εξ ορισμού:**
   - **build:** `VITE_VOICE_ENABLED` → `define: {__VOICE_ENABLED__}`, που διαβάζεται μέσω του `voice/flag.ts`. Κλειστό σημαίνει ότι ο κώδικας της φωνής δεν μπαίνει καν στο bundle·
   - **server:** `app.voice.enabled=false`. Δεν φορτώνεται κανένα bean και το `/api/voice/**` απαντά 404·
   - **allowlist:** `app.voice.allowed-users`. Κενή σημαίνει κανείς.

   Αν το flag είναι ανοιχτό αλλά λείπει κλειδί ή ID, το config απαντά `{enabled:false}` και γράφεται warning. Η εκκίνηση δεν αποτυγχάνει.

   Με ανοιχτό build flag αλλά κλειστό voice mode, το frontend κάνει μόνο ένα `GET /api/voice/config`. Το κάνει όταν ανοίγει το panel, μόνο για συνδεδεμένο χρήστη και παράλληλα με το chat. Καμία κλήση στο ElevenLabs, κανένα WebSocket προς `elevenlabs.io`, κανένα `getUserMedia`.

## 4. Σύγκριση STT και TTS

| Επιλογή | Τι δίνει | Ελληνικά | Καθυστέρηση | Κόστος | Απόφαση |
|---|---|---|---|---|---|
| Scribe realtime (WebSocket, single-use token) | partial και committed, VAD, keyterms | στο batch «Excellent»· στο realtime επαληθεύεται στο P1 | ~150 ms στο μοντέλο | credits ανά λεπτό, μετριέται στο P1 | **STT v1** |
| Batch STT μετά τη φράση | μόνο τελικό κείμενο | ναι | +1–2 s | χαμηλό | εφεδρεία, αν το realtime δεν έχει ελληνικά |
| Web Speech API | partial και final | el-GR στο Chrome | καλή | δωρεάν | όχι στο v1: ο ήχος πηγαίνει στη Google (#6) |
| Speech Engine / Agents | ολόκληρη φωνητική συνομιλία / δικός τους agent | ναι | καλή | ανά λεπτό | απορρίπτονται: δεύτερος βοηθός |
| TTS HTTP streaming μέσω backend | ήχος ανά πρόταση, σε chunks | ναι | TTFB μοντέλου + δίκτυο | credits ανά χαρακτήρα | **TTS v1** |
| TTS WebSocket (`stream-input`) | ροή κειμένου σε ήχο | ναι | λίγο γρηγορότερη πρώτη λέξη | ίδιο | μόνο αν το P7 δείξει κενό (#5) |
| Τοπικό ή offline TTS (`speechSynthesis`, τοπικά μοντέλα) | | | | | εκτός πεδίου (Δ11) |

**Μοντέλα TTS.** Τα credits ανά χαρακτήρα είναι εκτιμήσεις. Επαληθεύονται δωρεάν στο P1, από το `GET /v1/models` (`model_rates.character_cost_multiplier`).

| Μοντέλο | credits/χαρ. (εκτίμηση) | Στο P1 |
|---|---|---|
| v4 Turbo | ~0,5 | Γύρος A |
| Flash v2.5 | ~0,5 | Γύρος A· το normalization είναι κλειστό εξ ορισμού, οπότε δοκιμάζεται και το `on` |
| Eleven v4 | ~1 | μόνο αν αποτύχουν και τα δύο του Γύρου A |
| Multilingual v2 | ~1 | μόνο στις προτάσεις με αριθμούς, αν αποτύχουν |
| v3, v3 Conversational | | εκτός P1, για να κρατήσουμε credits και επειδή πιθανότατα δεν έχουν stitching (`previous_request_ids`) |

**Πού λύνεται κάθε απαίτηση:**

| Απαίτηση | Λύση |
|---|---|
| partial και τελική μεταγραφή | `scribeClient`: `partial_transcript`, `committed_transcript` |
| ακύρωση εγγραφής | «Ακύρωση» ή Esc: κλείνει το WebSocket και πετά τη μεταγραφή |
| barge-in | Πατάς το μικρόφωνο ενώ μιλά ο βοηθός: ο ήχος σταματά σε ≤150 ms και ξεκινά εγγραφή. Αν η απάντηση ακόμα έρχεται, καλείται `stop()` πριν από το `send()` |
| ουρά ήχου | `audioQueue`: χρονοπρογραμματισμός chunks στο Web Audio, με μία πρόταση μπροστά |
| διακοπή ομιλίας | «Διακοπή» ή Esc: gain ramp 30 ms και abort των fetch |
| reconnect | μία φορά, με νέο token, και replay του ήχου που έμεινε στο buffer |
| timeout | STT: σύνδεση 5 s, πρώτο partial 8 s, τελικό 3 s, φράση έως 60 s. TTS: πρώτο byte σε 5 s |
| fallback σε κείμενο | κάθε σφάλμα δείχνει μήνυμα και το panel δουλεύει όπως σήμερα |
| άρνηση μικροφώνου | «Μόνο ακρόαση»: γράφεις και ακούς την απάντηση |
| quota, budget, API errors | Τα σφάλματα του STT (`quota_exceeded`, `rate_limited`, `resource_exhausted`, `auth_error`, `session_time_limit_exceeded`, `insufficient_audio_activity`) και τα 402/429/5xx του TTS γίνονται κωδικοί `VOICE_*` με ελληνικό μήνυμα. Το ίδιο και οι δικές μας αρνήσεις (`VOICE_BUDGET`). Μετά από 3 αποτυχίες, circuit breaker για 60 s |

## 5. Φωνή και P1

**Φωνή: μόνο ο Stefanos.** Το ID διαβάζεται από το `~/.config/ergohub-voice/env` και δεν τυπώνεται. Καμία άλλη φωνή δεν δοκιμάζεται, δεν αναζητείται και δεν προτείνεται, ούτε όταν κάτι πάει στραβά.

**Δωρεάν έλεγχος.** Είναι το πρώτο βήμα του P1, μετά το GO του, και δεν κοστίζει credits:
- **`GET /v1/user/subscription`:** υπόλοιπο (B0), όριο και ημερομηνία ανανέωσης. Τα `can_extend_character_limit` και `allowed_to_extend_character_limit` πρέπει να δείχνουν ότι overage δεν γίνεται.
- **`GET /v1/voices/{id}`:**
  - όνομα Stefanos, προσβάσιμη φωνή από αυτό το κλειδί·
  - άδεια που επιτρέπει χρήση σε εφαρμογή·
  - χωρίς notice period ή `disable_at_unix`·
  - πολλαπλασιαστής ≤ 1 και παρουσία στο My Voices.
- **`GET /v1/models`:** ελληνικά και πολλαπλασιαστής ανά μοντέλο.

**Στάση πριν από κάθε χρέωση:**
- Αν είναι δυνατό overage, σταματώ. Το κλείνεις εσύ στον λογαριασμό.
- Αν ο Stefanos λείπει από το My Voices, τον προσθέτεις εσύ από το site. Έτσι το κλειδί δεν χρειάζεται δικαίωμα εγγραφής στο Voices.
- Αν το όνομα δεν ταιριάζει, η φωνή δεν είναι προσβάσιμη, η άδεια δεν το επιτρέπει, υπάρχει προγραμματισμένη απόσυρση ή ο πολλαπλασιαστής είναι πάνω από 1, σταματώ και σε ρωτώ. Δεν προτείνω άλλη φωνή.
- Αν το B0 είναι κάτω από 24.900, σου δείχνω πρώτα μικρότερα ταβάνια.

**Γύροι.** Κάθε γύρος μετά τον A τρέχει μόνο αν χρειαστεί.

| Γύρος | Τι | Εκτίμηση credits |
|---|---|---|
| A | Stefanos × {v4 Turbo, Flash v2.5} × σενάριο 611 χαρακτήρων, ένα request ανά πρόταση (13 μετρήσεις TTFB ανά μοντέλο) | ≈611 |
| A2 | Stefanos × v4, μόνο αν αποτύχουν και τα δύο του A | ≈611 |
| Αριθμοί | Multilingual v2 στις προτάσεις 3, 4, 6 και 7 (≈300 χαρακτήρες), μόνο αν αποτύχουν οι αριθμοί | ≈300 |
| B | ρυθμίσεις στο καλύτερο μοντέλο, μόνο αν χρειαστεί | 200–400 |
| STT smoke | ο ήχος του A στο Scribe realtime | ≤100 |

Αναμενόμενο κόστος ≈700, στη χειρότερη περίπτωση ≈2.000. Ταβάνι για το P1: 2.500.

**Ρυθμίσεις:**
- stability 0,5, similarity 0,75, style 0, speed 1,0, speaker boost·
- `language_code=el`, όπου το δέχεται το μοντέλο·
- `apply_text_normalization=auto`· στο Flash δοκιμάζουμε και το `on`.

**Τυφλή βαθμολόγηση από εσένα.** Τα αρχεία έχουν κωδικούς και η αντιστοίχιση μένει σε CSV που ανοίγεις στο τέλος. Κάθε κριτήριο παίρνει βαθμό 1–5.

| Κριτήριο | Βάρος |
|---|---|
| Προφορά | 25 |
| Τονισμός | 15 |
| Φυσικότητα | 15 |
| Αριθμοί, ημερομηνίες, ποσά | 15 |
| Ονόματα | 10 |
| Αγγλικοί όροι (ErgoHub, project, freelancer, chat, logo, eshop) | 10 |
| Ήρεμος, επαγγελματικός τόνος | 10 |

**Gates.** Αποκλείουν ένα μοντέλο, όσο καλό βαθμό κι αν έχει:
- TTFB p95 ≤ 800 ms·
- πολλαπλασιαστής ≤ 1·
- άδεια της φωνής για χρήση σε εφαρμογή·
- καμία προγραμματισμένη απόσυρση.

**Σενάριο TTS** (611 χαρακτήρες, 13 προτάσεις):

> Καλησπέρα, Κωνσταντίνε. Βρήκα τρία νέα projects στο ErgoHub που ταιριάζουν στο προφίλ σου ως freelancer. Το πρώτο είναι η «Ανακαίνιση eshop», με προϋπολογισμό 1.250 ευρώ και προθεσμία τις 15 Ιανουαρίου 2027. Η Μαρία Παπαδοπούλου σού έστειλε μήνυμα στο chat στις 18:45. Ο John Miller ζήτησε αλλαγές στο logo. Η μέση βαθμολογία σου είναι 4,8 στα 5, δηλαδή 96%. Η πληρωμή των €320 καταχωρίστηκε στις 3/2/2027. Πότε πληρώνεσαι; Ποτέ πριν από την παράδοση. Χρειάζεται επιβεβαίωση: αλλαγή έγκρισης χρήστη. Χρήστης: Γιώργος Αντωνίου. Για να γίνει, πάτησε «Επιβεβαίωση» στην κάρτα. Δεν το βρήκα στα κείμενα του ErgoHub.

Τι ελέγχει το σενάριο:
- **ονόματα:** κλητική, ελληνικά ονόματα και ένα αγγλικό·
- **όροι:** αγγλικές λέξεις μέσα σε ελληνική πρόταση·
- **αριθμοί:**
  - ποσά, με τελεία χιλιάδων και με €·
  - ημερομηνίες, ολογράφως και με καθέτους·
  - ώρα, δεκαδικός με κόμμα και ποσοστό·
- **τονισμός:** το ζεύγος «Πότε / Ποτέ»·
- **κείμενα του βοηθού:** το κείμενο μιας κάρτας και η φράση NONE_FOUND.

**Φράσεις για STT.** Στο P1 γίνεται μόνο smoke test με τον ήχο του Γύρου A. Τις φράσεις τις λες εσύ στο P5:
1. «Δείξε μου τα ανοιχτά projects.»
2. «Κάνε έγκριση τον χρήστη Γιώργο Αντωνίου.»
3. «Πόσες αιτήσεις έχω σε αναμονή;»
4. «Τι λέει η πολιτική για τις πληρωμές;»
5. «Άνοιξε το chat με τη Μαρία Παπαδοπούλου.»
6. «Πώς συνδέομαι με passkey;»
7. «Ποια είναι η προθεσμία για το logo;»
8. «Μην το εγκρίνεις ακόμα.»
9. «Ναι.»
10. «Όχι, δείξε μου πρώτα το προφίλ του.»

**Keyterms:** ErgoHub, project, projects, freelancer, passkey, chat, logo, eshop, admin, dashboard, portfolio, review. Μπαίνουν μόνο όροι του προϊόντος, ποτέ ονόματα χρηστών.

**Αρχεία ήχου.** Μένουν μόνο στο `~/Documents/ergohub-voice-eval/`, εκτός repo, με τυφλούς κωδικούς και ένα CSV με TTFB και request ids. Δεν γίνονται commit και δεν χρησιμοποιούνται ως cache. Σβήνονται μετά τη βαθμολόγηση, εκτός αν πεις αλλιώς.

## 5α. Προϋπολογισμός credits

**Ταβάνια ανά φάση.** Τα P0, P3 και P8 δεν χρεώνουν.

| Φάση | Ταβάνι | Αναμενόμενο |
|---|---|---|
| P1 μοντέλα και ρυθμίσεις | 2.500 | ≈700 |
| P2 live smoke του backend | 100 | ≈50 |
| P4 TTS μέσω :8099 | 1.000 | ≈400 |
| P5 STT και η δική σου δοκιμή | 2.000 | ≈1.000 |
| P6 screenshots των καταστάσεων | 300 | ≈100 |
| P7 σύγκριση | 4.000 | ≈2.000 |
| **Σύνολο** | **9.900** | **≈4.000–5.000** |

**Ledger.** Βρίσκεται στο `~/Documents/ergohub-voice-eval/credits-ledger.csv`.
- Κάθε χρεώσιμη κλήση γράφει ημερομηνία, φάση, μοντέλο, χαρακτήρες, πολλαπλασιαστή και εκτίμηση credits.
- Γράφει επίσης το υπόλοιπο πριν και μετά, όπως το δίνει το `/v1/user/subscription`.
- Μετρά το σωρευτικό κόστος S, ώστε μια μηνιαία ανανέωση των credits να μην το κρύβει.

**Πριν από κάθε χρεώσιμη φάση σού δείχνω:**

| Χαρακτήρες | Αναμενόμενο E / ταβάνι C | Υπόλοιπο τώρα (B0) | Μετά: B0−E (χειρότερο B0−C) | Για το demo, στη χειρότερη περίπτωση | Σωρευτικό S |
|---|---|---|---|---|---|

**Κανόνες στάσης.** Τους εφαρμόζουν και τα scripts μόνα τους, πριν από κάθε κλήση:
- αν B0 − C < 10.000, σταματώ και ζητώ νέο GO·
- αν S + C > 15.000, σταματώ·
- αν B0 − C − (ταβάνια των υπόλοιπων φάσεων) < 15.000, σταματώ ή προτείνω μικρότερα ταβάνια·
- αν S + C > 12.000, σε προειδοποιώ και ρωτώ·
- αν B0 < 24.900 (15.000 για το demo + 9.900 ταβάνια), προτείνω πρώτα μικρότερα ταβάνια.

**Όρια στον κώδικα:**
- **Ανά request και ανά απάντηση:** 400 και 1.200 χαρακτήρες.
- **Ανά ημέρα:** 2.000 χαρακτήρες ανά χρήστη και 6.000 συνολικά. Είναι τιμές για dev και ρυθμίζονται από env· τις τιμές του demo τις ορίζουμε στο P8.
- **Ανά λεπτό, ανά χρήστη:** 6 STT tokens και 30 TTS requests. Η συνεδρία STT διαρκεί έως 90 s.
- **`app.voice.min-reserve-credits=10000`:** αν το υπόλοιπο πέσει κάτω από αυτό ή δεν διαβάζεται, ο server αρνείται με `VOICE_BUDGET` και το UI μένει σε κείμενο (fail-closed).
- **Υπόλοιπο:**
  - είναι η τελευταία ανάγνωση του `/v1/user/subscription` (cache 5 λεπτά) μείον ό,τι χρεώσαμε από τότε·
  - το TTS μετρά ως χαρακτήρες × `app.voice.tts-credit-multiplier` (προεπιλογή 1,0)·
  - το STT μετρά ως tokens × 90 s × credits ανά λεπτό.
- **`app.voice.dry-run=true`:** το `/api/voice/speech` στέλνει σιωπή με header `X-Voice-Dry-Run: true`, χωρίς καμία κλήση στο ElevenLabs. Το χρησιμοποιούμε σε UI tests και screenshots.

**Υπολογισμός για το demo:** credits = γύροι × μέσοι χαρακτήρες που λέγονται × πολλαπλασιαστής.
- 30 γύροι × 400 χαρακτήρες × 0,5 = 6.000.
- Με πολλαπλασιαστή 1,0, 12.000.

Γι' αυτό προτιμάμε μοντέλο του Γύρου A (0,5), εφόσον περάσει τα gates.

## 6. Agentic ροή επιβεβαίωσης

Παράδειγμα: ένας admin λέει «Κάνε έγκριση τον χρήστη Γιώργο Αντωνίου». Η διαδρομή είναι η υπάρχουσα:

auth → ρόλος → scope guard → βοηθός → υπάρχον εργαλείο ergohub-mcp → ConfirmCard → κουμπί → `/assistant/confirm` → audit → follow-up.

| # | Τι γίνεται | Ποιος | Τι προσθέτει η φωνή |
|---|---|---|---|
| 1 | Committed μεταγραφή | ElevenLabs STT | partial στη μπάρα, χωρίς ανακοίνωση |
| 2 | Το gate κρίνει τη φράση καθαρή και καλεί `send(text)` | voice layer | τίποτε άλλο· το body είναι ίδιο με του πληκτρολογίου |
| 3 | JWT → `whoami` (ADMIN) → scope guard → το Claude διαλέγει εργαλεία. Τα εργαλεία ανάγνωσης τρέχουν. Το `set_user_approval` γίνεται `confirm` event και δεν εκτελείται τίποτα | βοηθός και MCP, αμετάβλητα | ο δίσκος δείχνει «εκτέλεση εργαλείου» με τον τίτλο του |
| 4 | Η ConfirmCard εμφανίζεται όπως σήμερα | UI, αμετάβλητο | Λέει: «Χρειάζεται επιβεβαίωση: αλλαγή έγκρισης χρήστη. Χρήστης: Γιώργος Αντωνίου. Έγκριση: ναι. Για να γίνει, πάτησε «Επιβεβαίωση» στην κάρτα.» Φέρνει το focus στην κάρτα (παρακάτω). Το μικρόφωνο δεν ανοίγει μόνο του |
| 5 | Ο χρήστης λέει «ναι», «οκ» ή «προχώρα» | voice layer | **Δεν στέλνεται.** Λέει «Για ασφάλεια, η επιβεβαίωση γίνεται μόνο με το κουμπί στην κάρτα.» και φέρνει το focus στην κάρτα |
| 6 | Ο χρήστης πατά «Επιβεβαίωση», με ποντίκι ή πληκτρολόγιο | UI → `confirm(id, true)`, αμετάβλητο | τίποτα |
| 7 | `/assistant/confirm`: νέος έλεγχος ταυτότητας → claim → `is_allowed` → MCP → audit → follow-up | βοηθός, αμετάβλητος | τίποτα |
| 8 | Η follow-up απάντηση εμφανίζεται και τα entities ενημερώνονται | UI | Η απάντηση λέγεται. Αν η ενέργεια ακυρώθηκε: «Η ενέργεια ακυρώθηκε.» Αν έληξε: «Η επιβεβαίωση έληξε. Ζήτησέ το ξανά, αν το θέλεις ακόμα.» |

**Focus στην κάρτα, χωρίς αλλαγή στο `ConfirmCard.tsx`.**
- Με ανοιχτό flag, το `AssistantPanel` βρίσκει μέσα στη λίστα το τελευταίο `section[aria-label="<pending.title>"]`.
- Του βάζει `tabindex="-1"` και του δίνει focus: στο section, ποτέ στο κουμπί. Δεν το κάνει αν γράφεις εκείνη τη στιγμή.
- Αν αυτό αποδειχθεί αναξιόπιστο (π.χ. δύο κάρτες με τον ίδιο τίτλο), η αλλαγή στην κάρτα γίνεται ξεχωριστή απόφαση (#9).

**Κανόνες:**
- **Μη admin.** Παίρνει την ίδια άρνηση που θα έπαιρνε γράφοντας· η φωνή απλώς τη λέει. Η φωνή δεν δίνει καμία εξουσία.
- **Ασάφεια στο νόημα.** Για παράδειγμα, «Κάνε έγκριση τον Γιώργο» όταν υπάρχουν δύο. Ο βοηθός ρωτά όπως ρωτά και σήμερα. Η φωνή δεν προσθέτει δική της λογική διευκρίνισης, γιατί αυτό θα ήταν αλλαγή στο prompt.
- **Ασάφεια στη μεταγραφή.** Ό,τι δεν είναι καθαρό δεν στέλνεται:
  - Κενή μεταγραφή ή μόνο «εεε»/«μμ»: απορρίπτεται με το μήνυμα «Δεν άκουσα κάτι. Πάτησε το μικρόφωνο και ξαναπροσπάθησε.»
  - Λιγότερα από 2 γράμματα, κόψιμο από το όριο χρόνου, reconnect με replay ή σφάλμα STT στη μέση: η φράση πάει στο πεδίο κειμένου με το μήνυμα «Δεν είμαι σίγουρος ότι σε άκουσα σωστά. Έλεγξε το κείμενο και πάτησε αποστολή.»

  Και τα δύο μηνύματα φαίνονται στη μπάρα και, αν το ηχείο είναι ανοιχτό, ακούγονται.
- **Pending κάρτα.** Όσο περιμένει μια κάρτα, δεν στέλνεται σκέτη συγκατάθεση ή άρνηση έως 3 λέξεων, όπως ναι, οκ, εντάξει, σωστά, επιβεβαιώνω, προχώρα, κάν' το, όχι, άκυρο, ακύρωσε. Μια πρόταση που απλώς ξεκινά με «όχι» («Όχι, δείξε μου πρώτα το προφίλ του») στέλνεται κανονικά.
- **Κείμενα της φωνής.** Η ίδια η φωνή φτιάχνει μόνο σταθερές ειδοποιήσεις του UI, συγκεντρωμένες στο `voice/strings.ts`. Ποτέ απαντήσεις για περιεχόμενο.

## 7. UI

**Αισθητική.** Ακολουθεί την ταυτότητα του ErgoHub v2:
- υλικά μόνο από το v2: ink `#141210`, off-white `#F3F0EA`, λάιμ `#D7F25C`· το πορτοκαλί `#ff6b35` μόνο στο send και στο orb·
- κάρτες 20–24 px, pill κουμπιά, Commissioner 800 και Inter. Στη φωνή δεν υπάρχουν sticker labels (βλ. «Ετικέτες»)·
- ζωντανή αλλά συγκρατημένη κίνηση: κάθε στιγμή μόνο ένα στοιχείο τραβά το μάτι, και οι μεταβάσεις κατάστασης κρατούν 180–240 ms. Χωρίς glow, blur ή διακοσμητικά εφέ (πλήρης λίστα στο §8).

**Κανόνες:**
- **Orb.** Είναι το κεντρικό στοιχείο: το πορτοκαλί `AuroraOrb`, αριστερά στη VoiceBar. Μεγέθη: 56 px στη VoiceBar του desktop, 44 px στη VoiceBar των 72 px του κινητού, 32 px στη συμπτυγμένη των 56 px. Το halo (`::after`) μένει μόνο στην κεφαλίδα. Αντικαθιστά τον δίσκο με τα ticks του αρχικού πλάνου· η κεντρική σκηνή δεν υλοποιείται (απόφαση του owner, 13-12, P3β).
- **Ετικέτες.** Καμία ορατή ετικέτα ή sticker στη φωνή («Μιλάω», «Μιλάς», «Έτοιμο», «Σε ακούω»). Κάθε κατάσταση έχει τη γραμμή κειμένου της VoiceBar και ανακοίνωση σε αόρατο `role=status` (§8). Αντικαθιστά τον αρχικό κανόνα για sticker (απόφαση του owner, 13-12, P3β).
- **Χώρος.** Η φωνητική επιφάνεια δεν καλύπτει ποτέ το chat ή μια ConfirmCard. Είναι flex sibling: η λίστα μικραίνει και κάνει scroll στην κάρτα.
- **Παλέτα.** Αυστηρή. Το σφάλμα δείχνει περίγραμμα off-white, κείμενο και κούνημα 300 ms (χωρίς κούνημα σε reduced motion), και το orb γίνεται γκρι. Τα σφάλματα δεν είναι ποτέ πορτοκαλί: το `#ff6b35` εμφανίζεται μόνο στο send και στο orb (αποφάσεις του owner, 13-12).
- **Συσκευές και προσβασιμότητα.** Desktop, mobile, reduced motion, πληκτρολόγιο, screen reader.
- **Header.** Με κλειστή φωνή μένει ακριβώς ίδιο. Όσο είναι ανοιχτό το voice mode, το `AuroraOrb` φεύγει από την κεφαλίδα και πηγαίνει στη VoiceBar με μία κίνηση 360 ms· στην οθόνη υπάρχει πάντα ένα orb. Εκεί είναι το στοιχείο που μιλά και κινείται (§8). Με το «Μόνο κείμενο» γυρίζει στην κεφαλίδα. **Αυτό αντιστρέφει τον κανόνα του P3α (13-12) «ακίνητο `AuroraOrb` στην κεφαλίδα όσο είναι ανοιχτή η φωνή»** (απόφαση του owner, 13-12, P3β).

Desktop: panel 400 px, όπως σήμερα, με το orb στη VoiceBar.

```
┌────────────────────────────────────────────┐
│ Βοηθός ErgoHub                         [x] │ header h-16, χωρίς orb όσο η φωνή είναι ανοιχτή
├────────────────────────────────────────────┤
│ μηνύματα (αμετάβλητα, με scroll)           │
│ ┌ ConfirmCard (μέσα στη λίστα) ──────────┐ │
│ │ Αλλαγή έγκρισης χρήστη                 │ │
│ │ Χρήστης   Γιώργος Αντωνίου             │ │
│ │ [Επιβεβαίωση] [Ακύρωση]   λήγει σε 4:52│ │
│ └────────────────────────────────────────┘ │
├────────────────────────────────────────────┤ VoiceBar 88 px, μόνο σε voice mode
│ ╭──────╮ «δείξε μου τα ανοιχτά pro…»       │ partial ή γραμμή κατάστασης, έως 2 γραμμές
│ │ orb  │                                   │ AuroraOrb 56 px, χωρίς halo, χωρίς ετικέτα
│ │ 56px │           [Ακύρωση] [ηχείο]       │ contextual 40 px, toggle 40 px
│ ╰──────╯                 Μόνο κείμενο      │ κουμπί κειμένου
├────────────────────────────────────────────┤
│ [ Γράψε μήνυμα…              ] [mic] [send]│ composer: mic 44 px αριστερά του send
└────────────────────────────────────────────┘
```

**Mobile** (panel `inset-x-3 bottom-3`):
- Η VoiceBar έχει ύψος 72 px και το orb 44 px.
- Όταν ανοίγει το πληκτρολόγιο της οθόνης (μικραίνει το `visualViewport`), η μπάρα γίνεται compact: 56 px, με orb 32 px.
- Στο compact μένουν μόνο το orb, μία γραμμή κειμένου, το contextual κουμπί και το ηχείο. Πρόταση του mockup: όσο μιλάς φαίνεται μόνο το «Ακύρωση», και το ηχείο επιστρέφει όταν η φωνή περιμένει.

| Στοιχείο | Θέση | Συμπεριφορά |
|---|---|---|
| Μικρόφωνο | στο composer, αριστερά του send, 44×44 | Στο πρώτο πάτημα ζητά συγκατάθεση (μία φορά) και ξεκινά εγγραφή. Όσο ακούει, γίνεται «Τέλος ομιλίας» (commit). Όσο μιλά ο βοηθός, κάνει barge-in |
| Πεδίο κειμένου | αμετάβλητο | πάντα ενεργό· εκεί πηγαίνει και η αμφίβολη μεταγραφή |
| Ηχείο on/off | δεξιά στη VoiceBar, 40×40 | `aria-pressed`, ετικέτα «Ομιλία απαντήσεων». Όταν είναι ανοιχτό, ακούγεται και ό,τι γράφεις |
| Διακοπή ομιλίας | contextual κουμπί «Διακοπή» | και με Esc |
| Ακύρωση εγγραφής | ίδια θέση, «Ακύρωση» | και με Esc· πετά τη μεταγραφή |
| Έξοδος από voice mode | «Μόνο κείμενο» | Κλείνει μικρόφωνο και ήχο, και το panel γίνεται ακριβώς όπως σήμερα |
| Πρόταση «Μόνο κείμενο» | στη VoiceBar | Μετά από δύο συνεχόμενες αποτυχίες στη μετατροπή ομιλίας σε κείμενο, η VoiceBar προτείνει «Μόνο κείμενο». Δεν κλείνει μόνη της τη φωνή (απόφαση 13-12) |
| Κάρτες επιβεβαίωσης | αμετάβλητες, μέσα στη λίστα | Ποτέ επικάλυψη. Όσο το voice mode είναι ανοιχτό και εκκρεμεί κάρτα, κάτω από τα κουμπιά της φαίνεται η γραμμή «Η επιβεβαίωση γίνεται μόνο με το κουμπί». Με κλειστή φωνή η κάρτα μένει ακριβώς όπως σήμερα. Πώς μπαίνει η γραμμή χωρίς να αλλάξει το T1, κρίνεται στο P4 (απόφαση 13-12) |
| Συγκατάθεση | inline, στη θέση της VoiceBar, όχι modal | «Ενεργοποίηση μικροφώνου» / «Μόνο ακρόαση απαντήσεων» / «Όχι τώρα» |

**Πληκτρολόγιο και αποθήκευση:**
- Δεν υπάρχει global hotkey στο v1.
- Το πρώτο Esc σταματά ό,τι κάνει η φωνή· το δεύτερο κλείνει το panel.
- Το voice mode ξεκινά πάντα κλειστό.
- Στο localStorage, ανά χρήστη, μένουν μόνο τρία πράγματα: η συγκατάθεση (με την έκδοση του κειμένου), το ηχείο και το «Πάντα έλεγχος».

**Κείμενο συγκατάθεσης** (P4γ, `strings.ts`):

> **Φωνή στον βοηθό.** Για να ακούς τις απαντήσεις, το κείμενό τους στέλνεται στην ElevenLabs, που το κάνει ομιλία. Αν ανοίξεις και το μικρόφωνο, στέλνεται εκεί και η φωνή σου, για να γίνει κείμενο. Το ErgoHub δεν κρατά ηχογραφήσεις.

Αν αλλάξει το νόημά του, ανεβαίνει το `CONSENT_VERSION` στο `prefs.ts` και ρωτάμε ξανά όλους.

**Όπως υλοποιήθηκε στο P4γ:**
- Ως το P5 δεν υπάρχει μικρόφωνο, άρα η συγκατάθεση δείχνει μόνο «Μόνο ακρόαση απαντήσεων» και «Όχι τώρα». Το «Ενεργοποίηση μικροφώνου» εμφανίζεται μόλις ο controller δώσει το `onMicrophone`. Όποιος διάλεξε «μόνο ακρόαση» έχει `consent.microphone: false` και θα ξαναερωτηθεί στο P5.
- Το κουμπί μένει στο slot του μικροφώνου όσο η φωνή είναι κλειστή. Δεύτερο πάτημα ή Esc κλείνει τη συγκατάθεση.
- Λέγονται μόνο απαντήσεις που ξεκινούν αφού ανοίξει η φωνή. Οι παλιές δεν διαβάζονται.
- Η λίστα συνομιλιών παίρνει τη θέση της μπάρας, άρα σταματά και την ομιλία. Το ίδιο κάνουν η νέα συνομιλία και το κλείσιμο του panel, που κλείνει και τη φωνή.
- «Διακοπή» πριν γραφτεί κάτι σταματά και την ερώτηση (το `stop` του βοηθού). Από εκεί και πέρα σταματά μόνο τη φωνή. Το stop του composer δεν σταματά τη φωνή.
- Το κλειδί στο localStorage έχει hash του username και όχι το ίδιο το όνομα, γιατί μένει και μετά την αποσύνδεση.

## 8. Animation και state machine

**Controller (`voiceMachine.ts`)**

| Κατάσταση | Τι σημαίνει | Επόμενη |
|---|---|---|
| `off` | αρχική κατάσταση, ή μετά το «Μόνο κείμενο» | `arming` (mic) |
| `arming` | συγκατάθεση → getUserMedia → worklet → token → WebSocket | `listening` / `error` / `idle` (άρνηση μικροφώνου = μόνο ακρόαση) |
| `idle` | voice mode ανοιχτό, μικρόφωνο κλειστό | `arming` / `off` |
| `listening` | WebSocket ανοιχτό· η σημαία `voiceActive` βγαίνει από την ένταση | `finalizing` (VAD ή «Τέλος ομιλίας») / `idle` (Ακύρωση) / `error` |
| `finalizing` | αναμονή για committed, έως 3 s | `idle` (αποστολή) / `review` / `error` |
| `review` | αμφίβολη μεταγραφή στο πεδίο κειμένου | `idle` |
| `error` | σφάλμα φωνής με κωδικό | `idle`, μετά το μήνυμα |

Παράλληλα, ο ήχος έχει δύο καταστάσεις: `silent` και `speaking`.

**Orb.** Η οπτική κατάσταση βγαίνει από τον controller, τον ήχο και τον βοηθό. Όταν ισχύουν πολλές μαζί, κερδίζει η πρώτη της σειράς: error > user speaking > listening > transcribing > assistant speaking > confirmation required > tool execution > thinking > muted > idle.

Το orb είναι το πορτοκαλί `AuroraOrb` της κεφαλίδας, με την κατεύθυνση Ζ «Αρθρώνει» (απόφαση του owner, 13-12, P3β). Όσο η φωνή είναι ανοιχτή, είναι το στοιχείο που μιλά και κινείται· αντικαθιστά τον δίσκο με τα 48 ticks του αρχικού πλάνου. Τα νούμερα έρχονται από το `docs/superpowers/reports/2026-12-13-voice-mockup.html` (`omega`, `rawK`, `kz`, `paintSpeak`, `paintUser`).

| Κατάσταση | Τι δείχνει | Ανακοίνωση (`role=status`) |
|---|---|---|
| idle | αργή περιστροφή, μία στροφή ανά 9 s, όπως σήμερα | — |
| listening | λάιμ και ακίνητο: σειρά σου | «Σε ακούω» |
| user speaking | λάιμ, γυρίζει αργά και μεγαλώνει έως 8% με την ένταση της φωνής σου | — (για να μη σκεπάζει τη φωνή σου) |
| transcribing | γρήγορη περιστροφή, μία στροφή ανά 1,8 s | «Μετατρέπω σε κείμενο» |
| thinking | γρήγορη περιστροφή, όπως σήμερα (1,8 s) | «Σκέφτομαι» |
| tool execution | γρήγορη περιστροφή και chip με τον τίτλο του εργαλείου στο μήνυμα | ο τίτλος του εργαλείου |
| assistant speaking | πορτοκαλί, αρθρώνει με τη φωνή: κίνηση Ζ, παρακάτω | «Μιλάω», μία φορά |
| confirmation required | ακίνητο ώσπου να πατηθεί το κουμπί της κάρτας | «Χρειάζεται επιβεβαίωση» |
| muted | αργή περιστροφή του idle· δεν αρθρώνει, αφού δεν ακούγεται τίποτα | «Η ομιλία απαντήσεων είναι κλειστή» |
| error | γκρι (grayscale, αδιαφάνεια 0,7) και ακίνητο, περίγραμμα off-white στη VoiceBar, κούνημα 300 ms, ποτέ πορτοκαλί | το μήνυμα του σφάλματος |

**Απορρίφθηκε στη δοκιμή του owner (15-12):** το orb και η κίνηση Ζ πιο κάτω. Ισχύει το P6β της «Κατάστασης»: χωρίς orb, φωνή μέσα στη συνομιλία. Οι απαγορεύσεις και τα υλικά της ενότητας μένουν.

**Κίνηση Ζ «Αρθρώνει»:**
- **Όταν μιλά ο βοηθός.** Σε κάθε συλλαβή το orb πλαταίνει και ψηλώνει με σταθερό εμβαδό: `transform: scale(1/sy, sy)` με `sy = 1 − k`. Για συλλαβή με αρχή `t0`, διάρκεια `d` και ένταση `a0` (0–1): `x = (t − t0)/d`, `a = 0,075·a0`. Στο πρώτο 30% `k = −0,45·a·sin(π·x/0,3)` (στενεύει και ψηλώνει λίγο), στο υπόλοιπο 70% `k = a·sin(π·(x − 0,3)/0,7)` (πλαταίνει και χαμηλώνει). Άρα το πλάτος μεγαλώνει έως ≈8% (`1/0,925`). Το `k` εξομαλύνεται με πυρήνα `[1, 0,8, 0,6, 0,42, 0,28, 0,16]` σε βήματα 12 ms (`kz`). Στο mockup οι συλλαβές είναι προσομοίωση. Από τον πραγματικό ήχο (P6): RMS ανά 12 ms των samples που μπαίνουν στην ουρά, τη στιγμή που ακούγονται (`audioQueue.level()`), σε 0–1 από −50 έως −10 dBFS· συλλαβή ξεκινά όταν η ένταση φτάνει 0,35 και έχει ανέβει 0,15 πάνω από το χαμηλότερο σημείο μετά την προηγούμενη, με διάρκεια 200 ms και `a0` την ένταση. Χωρίς AnalyserNode.
- **Περιστροφή.** Όσο μιλά, σταθερά 90°/s, δηλαδή μία στροφή ανά 4 s. Στη σκέψη, στο transcribing και στο tool execution 200°/s (1,8 s τη στροφή), σε αναμονή 40°/s (9 s). Η ομιλία δεν γυρίζει ποτέ γρηγορότερα από τη σκέψη· την ομιλία τη δείχνει μόνο το σχήμα. Η περιστροφή αλλάζει τη γωνία του conic gradient (`from Rdeg`) και όχι το `rotate`, ώστε το τέντωμα να μένει οριζόντιο και κατακόρυφο.
- **Χρώμα.** Το conic gradient του `AuroraOrb`, όπως σήμερα: λάιμ, πορτοκαλί, ανοιχτό λάιμ, λάιμ, σε ίσα διαστήματα (`#d7f25c 0%`, `#ff6b35 33,33%`, `#effabe 66,67%`, `#d7f25c 100%`).
- **Όταν μιλά ο χρήστης.** Λάιμ orb (λάιμ έως 45%, λάιμ με 60% λευκό στο 72%), `rotate(40°/s)` και `scale(1 + 0,08·v)`, όπου `v` η ένταση του μικροφώνου (0–1), εξομαλυμένη με τον ίδιο πυρήνα.
- **Ετικέτες.** Καμία ορατή («Μιλάω», «Μιλάς», «Έτοιμο», «Σε ακούω»). Το «Μιλάω» ακούγεται μόνο από το αόρατο `role=status`, μία φορά.
- **Χρώματα.** Τα σφάλματα δεν είναι ποτέ πορτοκαλί: το orb γίνεται γκρι. Το πορτοκαλί εμφανίζεται μόνο στο send και στο orb.
- **Υλικά.** Μόνο από το v2: Commissioner 800 και Inter, ink `#141210`, off-white `#F3F0EA`, λάιμ `#D7F25C`, pill κουμπιά, κάρτες 20–24 px.
- **Απαγορεύονται:** σωματίδια, κύματα τύπου Siri, equalizer με συμμετρικές μπάρες, gradient ή shimmer σε κείμενο, νέον, σκιές που λάμπουν, θόλωμα, κύκλοι που πάλλονται χωρίς λόγο, glow, μωβ ή μπλε gradients, πλήρης οθόνη.
- **Προσοχή.** Κάθε στιγμή μόνο ένα στοιχείο τραβά το μάτι.
- **Απορρίφθηκαν ολόκληρες (13-12):** A «Μαρκαδόρος», B «Μετρητής», VOLM, Γ «Έκλειψη» (δίσκος λάιμ), Δ «Αυτοκόλλητα», Ε «Χρώμα με τη φωνή». Δεν επανέρχονται, ούτε ως παραλλαγή.

**Τεχνικά:**
- **Σχεδίαση.** Χωρίς canvas. Το orb είναι στοιχείο με CSS, και ένας βρόχος rAF γράφει από refs μόνο το `style` του (`background`, `transform`), όχι React state. Οι μεταβάσεις κατάστασης κρατούν 180–240 ms. Στο P6: ο βρόχος γράφει custom properties (`--orb-sx`, `--orb-sy`, `--orb-r`, `--orb-phase`) και το `voice.css` τις εφαρμόζει, ώστε το TS να μην έχει λέξεις του Tailwind. Η περιστροφή σε αναμονή και σκέψη είναι CSS animation του `--orb-r` (`@property`), που συνεχίζει από τη γωνία του τελευταίου frame. Το `AuroraOrb` της κεφαλίδας κρύβεται μόνο από το `voice.css`, με `:has([data-voice-open])`· το CSS με κλειστό flag μένει ίδιο.
- **Renders.**
  - Το React state αλλάζει μόνο όταν αλλάζει κατάσταση.
  - Τα partials ενημερώνονται έως 10 φορές το δευτερόλεπτο και μόνο μέσα στη VoiceBar.
  - Η φωνή δεν ξανακάνει render το `MessageList`· το ελέγχει test που μετρά renders.
- **rAF.** Τρέχει μόνο όσο το orb ακολουθεί φωνή· η αργή και η γρήγορη περιστροφή είναι CSS animation, όπως στο mockup. Σταματά όταν η σελίδα είναι κρυμμένη.
- **Reduced motion.** Το orb μένει στρογγυλό και ακίνητο σε κάθε κατάσταση, χωρίς περιστροφή και χωρίς τέντωμα· την κατάσταση τη λένε το χρώμα και η γραμμή κειμένου της VoiceBar. Το κείμενο προχωρά λέξη λέξη χωρίς το σβήσιμο των 140 ms. Δεν υπάρχει κούνημα.
- **Screen reader.** Το orb είναι `aria-hidden`. Ένα polite `role=status` (debounce 300 ms) ανακοινώνει τις καταστάσεις. Το partial δεν ανακοινώνεται.
- **Contrast.** Λάιμ και κρέμ πάνω σε night περνούν το AA· επαλήθευση στο P6: η γραμμή (#cfc9c0 σε #2a2622) ≈ 9:1. Το σφάλμα έχει πάντα κείμενο, όχι μόνο χρώμα.
- **Κείμενο και φωνή μαζί (αίτημα του owner, 13-12· μορφή εγκρίθηκε στο P3β).** Όταν η φωνή είναι ανοιχτή και ακούγεται η απάντηση, το κείμενο στο μήνυμα προχωρά λέξη λέξη μαζί με τη φωνή. Γίνεται με το CSS Custom Highlight API πάνω σε αμετάβλητο text node, χωρίς αλλαγή στο DOM του `MessageList`: όσες λέξεις δεν ειπώθηκαν έχουν `color: transparent` (`w-hide`), και κάθε νέα λέξη έρχεται με σβήσιμο 140 ms σε δύο βήματα (αδιαφάνεια 0,35 και μετά 0,7, από 70 ms). Στο mockup ο MutationObserver μετρά 0. Με κλειστό ηχείο το κείμενο έρχεται όπως σήμερα.
  - **Συγχρονισμός ανά πρόταση (απόφαση του owner, 13-12: (β)).** Ο backend δεν αλλάζει· το `/speech` μένει σκέτο PCM, χωρίς timestamps. Κάθε segment του renderer ξέρει από ποιο κομμάτι του μηνύματος βγήκε (§10, `SpokenSegment`). Όταν αρχίζει να ακούγεται ο ήχος του, αρχίζει να φαίνεται και το κομμάτι του, λέξη λέξη, με εκτιμώμενο ρυθμό: διάρκεια του segment δια πλήθος λέξεων. Η διάρκεια είναι τα bytes του PCM δια 48.000 μόλις τελειώσει το stream· ως τότε εκτιμάται από τους χαρακτήρες που λέγονται (P2δ: 85 χαρακτήρες σε 5,52 s, ≈65 ms ο χαρακτήρας). Όταν τελειώσει ο ήχος του segment, φαίνεται ολόκληρο το κομμάτι του, ακόμη κι αν η εκτίμηση έμεινε πίσω.
  - Σε διακοπή, barge-in, σφάλμα TTS ή κλείσιμο της φωνής φαίνεται αμέσως όλο το κείμενο. Κείμενο δεν μένει ποτέ κρυμμένο χωρίς ήχο που παίζει.
  - **Όπως υλοποιήθηκε (P4γ, `sync/textReveal.ts`).** Το κείμενο περιμένει τον ήχο έως 3 s, πριν από τον πρώτο ήχο ή αν αργήσει μια πρόταση. Μετά φαίνεται όπως έρχεται, ώσπου να ξανακουστεί η φωνή· λέξη που φάνηκε δεν ξανακρύβεται. Όλο το κείμενο φαίνεται πριν ακουστούν οι σταθερές ειδοποιήσεις και οι κάρτες. Κουκκίδες, πλαίσια και φόντα που ανήκουν σε κείμενο που περιμένει κρύβονται με `opacity`, όχι με `visibility`, ώστε ο screen reader να έχει πάντα όλο το μήνυμα. Browser χωρίς Highlight API δείχνει το κείμενο όπως έρχεται, με φωνή κανονικά.
  - Το (α), λέξη προς λέξη με τα timestamps του ElevenLabs, απορρίφθηκε: τα docs (13-12, χωρίς κλήση) δεν επιβεβαιώνουν ότι το `eleven_v4_turbo` δουλεύει με το `/stream/with-timestamps`, και θα άλλαζε το `/speech` του P2.

**Ήχοι έναρξης και τέλους, δόνηση** (απόφαση του owner, 13-12: «Ξύλο»). Οι τιμές είναι όπως στη σελίδα `docs/superpowers/reports/2026-12-13-voice-earcons.html`.
- **Πότε παίζουν (απόφαση του owner, 13-12):**
  - ο ήχος έναρξης παίζει όταν ανοίξει πραγματικά το μικρόφωνο, μετά την άδεια·
  - ήχος προς το STT φεύγει μόνο αφού τελειώσει ο ήχος έναρξης, σε ≈0,3 s·
  - ο ήχος τέλους παίζει όταν κλείσει η φωνή·
  - κανένας ήχος σε σφάλμα ή όσο μιλά ο βοηθός, και κανένας ήχος έναρξης στο «μόνο ακρόαση»·
  - με κλειστό ηχείο μένει μόνο η δόνηση.
- **Νότες:** στην έναρξη Λα4 440 Hz και 75 ms μετά Μι5 659,26 Hz. Στο τέλος ανάποδα, λίγο πιο σιγά.
- **Χροιά μαρίμπας:** ημίτονα με λόγους 1 / 3,93 / 9,4 και πλάτη 1 / 0,30 / 0,06, επίθεση 4 ms, διάρκεια 0,28–0,32 s.
- **Χτύπημα:** 20 ms θόρυβος, band-pass στα 2,4 και 2,6 kHz, Q 1,4, πτώση 2,5 ms.
- **Χώρος:** reverb 0,6 s με 14% wet, low-pass στα 8,5 kHz, ήπιος compressor.
- **Ένταση:** έναρξη −20 dB, τέλος −21,2 dB, σε παράθυρο 100 ms. Peak −10,2 και −11,1 dBFS, άρα κάτω από τη φωνή του βοηθού.
- **Orb:** σε κάθε νότα κάνει μία άρθρωση Ζ (280 ms, έως 8%). Με reduced motion δεν κάνει καμία.
- **Δόνηση στο Android με Chrome:** `navigator.vibrate([10, 60, 16])` στην έναρξη και `[18]` στο τέλος. Μόνο σε συσκευή αφής (`maxTouchPoints > 0` ή `pointer: coarse`) και μέσα στο handler του πατήματος.
- **Δόνηση στο iPhone:** κρυφό `<input type="checkbox" switch>` με `label.click()`, ένας παλμός. Δεύτερος παλμός στην έναρξη μόνο αν το επιτρέπει το iOS. Είναι ανεπίσημο, best effort.
- **Firefox και υπολογιστής:** καμία δόνηση. Στο iPhone ο διακόπτης σίγασης κόβει τον ήχο και μένει μόνο ο παλμός.
- **Κώδικας αναφοράς:** `EARCONS`, `play` και `haptic` μέσα στη σελίδα.

## 9. Ακριβή αρχεία

**Νέα στο backend** (`src/main/java/dit/hua/gr/backend/voice/`):
- **`VoiceProperties`:** `@ConfigurationProperties("app.voice")` με τα πεδία:
  - enabled, allowed-users, api-key, voice-id, μοντέλα·
  - όρια, `min-reserve-credits`, `tts-credit-multiplier`, `dry-run`·
  - ρυθμίσεις TTS με προεπιλογές τις τιμές του P1γ: `language-code` el, `text-normalization` auto, `stability` 0,5, `similarity` 0,75, `style` 0, `speed` 1,0, `speaker-boost` true.
- **`VoiceConfig`:** `@ConditionalOnProperty(prefix="app.voice", name="enabled", havingValue="true")` και `@EnableConfigurationProperties`. Ορίζει beans για client, budget και δύο `RequestRateLimiter`.
- **`VoiceController`:** ίδια συνθήκη, τρία endpoints, τοπικό `@ExceptionHandler(VoiceException.class)`.
- **`ElevenLabsClient`:** `RestClient` πάνω σε JDK HttpClient (connect 3 s, read 10 s), με ανάγνωση υπολοίπου.
- **`VoiceBudget`:** ημερήσια όρια σε ζώνη Europe/Athens, στη μνήμη, και έλεγχος αποθέματος με βάση το υπόλοιπο.
- **`VoiceException`** και τα records `SpeechRequest`, `SttTokenResponse`, `VoiceConfigResponse`.

**Νέα tests στο backend** (`src/test/java/dit/hua/gr/backend/voice/`): `VoiceDisabledIT`, `VoiceControllerIT`, `ElevenLabsClientTest`, `VoiceBudgetTest`.

**Νέα στο frontend** (`frontend/src/voice/`):
- Βασικά: `flag.ts`, `strings.ts`, `metrics.ts`, `voice.css`.
- Components: `VoiceLayer.tsx` (lazy chunk), `VoiceBar.tsx`, `MicButton.tsx`, `VoiceConsent.tsx`, `VoiceStatus.tsx`.
- API: `api/voiceApi.ts`.
- Controller: `controller/voiceMachine.ts`, `controller/useVoiceController.ts`.
- STT: `stt/micCapture.ts`, `stt/pcm-worklet.ts`, `stt/scribeClient.ts`, `stt/transcriptGate.ts`.
- TTS: `tts/audioQueue.ts`, `tts/answerSpeaker.ts`.
- Speech: `speech/render.ts`, `speech/segment.ts`, `speech/cardSpeech.ts`, `speech/lexicon.ts`.
- Orb: `orb/VoiceOrb.tsx`, `orb/orbState.ts`, `orb/motion.ts` (`omega`, `kz`, `paintSpeak`, `paintUser`).
- Tests δίπλα σε κάθε μονάδα (`*.test.ts`).

**Νέα tests εκτός `voice/`:**
- `components/assistant/__tests__/AssistantPanel.voiceOff.test.tsx` (T1, στο P0b) και `AssistantPanel.voiceOn.test.tsx`·
- `frontend/e2e/voice.spec.ts` και `frontend/e2e/fixtures/voice/**`.

**Τα μόνα υπάρχοντα αρχεία που αλλάζουν:**
- **`frontend/src/components/assistant/AssistantPanel.tsx`:**
  - lazy `VoiceLayer`·
  - slots για τη VoiceBar και το mic·
  - το Esc ρωτά πρώτα τη φωνή·
  - focus στην κάρτα (§6).

  Όλα πίσω από το flag, χωρίς νέες utility classes.
- **Μέρος 2 του P6, ισχύει και με κλειστό flag:**
  - νέα `layouts/SignedInLayout.tsx` και `layouts/__tests__/SignedInLayout.test.tsx`·
  - `App.tsx` (οι διαδρομές μέσα στο layout) και `layouts/RoleShell.tsx` με το test του (χωρίς launcher)·
  - `lib/forgetUser.ts` (event στο sign out)·
  - `AssistantPanel.tsx` και `AssistantLauncher.tsx` (σε κινητό το panel κλείνει όταν ανοίγει πηγή).
- **`frontend/vite.config.ts`** (`define`) και **`frontend/src/vite-env.d.ts`** (`declare const __VOICE_ENABLED__: boolean`).
- **`frontend/eslint.config.js`:** `@typescript-eslint/no-restricted-imports` για το `src/voice/**`.
- **`src/main/resources/application.properties`:** μόνο νέες γραμμές `app.voice.*` (`enabled=false`).

**Εργαλεία:**
- `tools/voice-guard.sh` (P0a)·
- `tools/voice-eval/`: `tts_eval.py` (μόνο stdlib), `stt_eval.mjs` (Node 22), `compare_live.py`, `script_el.txt`, `stt_utterances_el.txt`·
- `tools/voice-stack/`: compose και scripts για τα απομονωμένα stacks.

**Docs:** το πλάνο στο `docs/superpowers/plans/2026-12-13-voice-mode.md` και η αναφορά του P7 στο `docs/superpowers/reports/`.

**Δεν αλλάζουν** (τα ελέγχει το guard):
- `assistant/`, `knowledge/`, ergohub-mcp·
- `src/main/resources/db/` και κάθε υπάρχον `.java`·
- `ConfirmCard.tsx`, `MessageList.tsx`, `hooks/useAssistant.ts`, `frontend/src/api/`·
- τα υπάρχοντα tests, εκτός από το `RoleShell.test.tsx` (μέρος 2 του P6)·
- nginx, `docker/`, `kubernetes/`·
- `pom.xml`, `package.json` και lockfiles.

## 10. Contracts

### Backend → browser

Όλα τα endpoints θέλουν JWT, όπως όλο το `/api`. Όταν το flag του server είναι κλειστό, απαντούν 404.

**`GET /api/voice/config` → 200**
```json
{
  "enabled": true,
  "stt": { "languageCode": "el", "sampleRate": 16000, "maxUtteranceSeconds": 60,
           "commitStrategy": "vad", "vadSilenceSeconds": 0.7 },
  "tts": { "format": "pcm_s16le", "sampleRate": 24000,
           "maxCharsPerRequest": 400, "maxCharsPerAnswer": 1200 },
  "limits": { "dailyCharsLeft": 1840 }
}
```
- Η απάντηση δεν περιέχει voice ID ούτε μοντέλο.
- Για χρήστη εκτός allowlist, ή όταν λείπει κλειδί ή ID, απαντά `{"enabled": false}` με 200. Έτσι το UI απλώς δεν δείχνει το μικρόφωνο.

**`POST /api/voice/stt-token`** (κενό body) **→ 200**
```json
{
  "token": "…", "expiresAt": "2026-12-13T18:05:00Z",
  "url": "wss://api.elevenlabs.io/v1/speech-to-text/realtime",
  "query": { "model_id": "scribe_v2_realtime", "language_code": "el", "audio_format": "pcm_16000",
             "commit_strategy": "vad", "vad_silence_threshold_secs": 0.7,
             "include_timestamps": false, "keyterms": ["ErgoHub", "project", "passkey"] }
}
```
- Upstream: `POST /v1/single-use-token/realtime_scribe?max_session_duration_seconds=90`.
- Όριο: 6 tokens το λεπτό ανά χρήστη.
- Πριν από την έκδοση ελέγχονται το απόθεμα και το ημερήσιο όριο.
- Το `model_id` οριστικοποιείται στο P1.

**`POST /api/voice/speech`**
```json
{ "text": "Βρήκα τρία νέα projects που ταιριάζουν στο προφίλ σου.", "previousRequestIds": ["…"], "purpose": "answer" }
```
- **Request:** `text` 1–400 χαρακτήρες, `previousRequestIds` έως 3, `purpose` ∈ `answer|card|notice`.
- **Απάντηση 200:**
  - `application/octet-stream`, PCM16 LE 24 kHz mono, σε chunks·
  - headers `X-Voice-Format: pcm_s16le_24000`, `X-Voice-Request-Id`, `X-Accel-Buffering: no`, `Cache-Control: no-store`·
  - σε dry-run, επιπλέον `X-Voice-Dry-Run: true`.
- **Πριν από την κλήση:** allowlist, όριο ανά λεπτό, ημερήσιο όριο, απόθεμα 10.000. Τα σφάλματα έρχονται πάντα πριν από το πρώτο byte. Αν το stream κοπεί αργότερα, ο client το χειρίζεται ως αποτυχία της πρότασης.
- **Upstream:** `POST /v1/text-to-speech/{voice_id}/stream?output_format=pcm_24000`.
  - Το voice ID βάζει ο server.
  - Header `xi-api-key`.
  - Body με `model_id`, `language_code`, `voice_settings`, `previous_request_ids`, `apply_text_normalization`.
- **`voice_not_found`:** γίνεται `VOICE_UNAVAILABLE` και το UI μένει σε κείμενο. Δεν υπάρχει εφεδρική φωνή.

**Σφάλματα** (ProblemDetail με πεδίο `code`):

| code | HTTP | Πότε |
|---|---|---|
| `VOICE_BAD_REQUEST` | 400 | κενό ή πάνω από 400 χαρακτήρες, άκυρο `purpose` |
| `VOICE_NOT_ALLOWED` | 403 | εκτός allowlist |
| `VOICE_RATE_LIMITED` | 429 | πάνω από το όριο ανά λεπτό |
| `VOICE_BUDGET` | 429 | δική μας άρνηση: ημερήσιο όριο, απόθεμα κάτω από 10.000, υπόλοιπο που δεν διαβάζεται |
| `VOICE_QUOTA` | 503 | 402 ή quota από το ElevenLabs |
| `VOICE_UNAVAILABLE` | 503 | λείπει κλειδί ή ID, 5xx, auth upstream, `voice_not_found` |
| `VOICE_TIMEOUT` | 504 | κανένα byte μέσα σε 5 s |
| `VOICE_BLOCKED` | μόνο στον browser | ο ήχος ήρθε, αλλά ο browser δεν τον παίζει· η μπάρα δείχνει «Δοκίμασε ξανά» (P4γ) |

Τα logs έχουν μόνο metadata: user id, purpose, χαρακτήρες, credits, διάρκεια, TTFB, request id, κωδικό. Ποτέ κείμενο, ήχο, κλειδί ή voice ID.

### Frontend, εσωτερικά
```ts
// AssistantPanel → VoiceLayer: read-only view, no confirm
type VoiceAssistantView = Readonly<Pick<UseAssistant, 'messages' | 'status' | 'pending' | 'send' | 'stop'>>;
type ComposerHandle = { setText(text: string): void; focus(): void };
type VoiceSlots = { bar: HTMLElement | null; mic: HTMLElement | null };   // P4α: portal targets in the panel
type VoiceLayerProps = { assistant: VoiceAssistantView; composer: ComposerHandle; registerEscape(fn: () => boolean): void; slots: VoiceSlots };

type Transcript = { text: string; reconnected: boolean; truncated: boolean; error?: string };
gate(t: Transcript, ctx: { pending: boolean }): 'send' | 'review' | 'confirm-hint' | 'drop';
type SpokenSegment = { say: string; from: number; to: number };   // [from, to): span of the message text it came from (§8, sync per sentence)
renderSpeech(text: string, ctx: { citations: number; final: boolean }): { segments: SpokenSegment[]; notices: string[] };
segment(text: string, ctx: { first: boolean }): string[];   // first ≤120 chars, then ≤400
segmentRanges(text: string, ctx: { first: boolean }): [number, number][];   // same cuts, as offsets (P4β)
gateNotice(verdict: GateVerdict): string | null;   // P4β
voiceReducer(state: VoiceState, event: VoiceEvent): VoiceState;   // P4β: pure machine of §8, same object for an event that does not fit
cardSpeech(card: UseAssistant['pending'][number]): string;   // one card: pending is an array of cards (P4β)

// P4γ
createVoiceApi(): { config(): Promise<VoiceConfig>; speech(request, signal): Promise<{ requestId: string | null; chunks: AsyncIterable<Uint8Array> }> };
createAudioQueue({ onBlocked }): AudioQueue;   // unlock, context, open(events): Track, stop, close(lingerMs?)
createAnswerSpeaker({ api, queue, onStart, onEnd, onError }): AnswerSpeaker;   // available, begin, update(answer), stop, blocked, progress
createTextReveal({ reducedMotion }): TextReveal;   // follow({ log, index, progress }), source(text), showAll
createEarcons(context: () => AudioContext | null);   // play(cue) in the context of the audio queue; cueFor(event) holds the 5 rules of §8
```

**Speaker και ουρά ήχου (P4γ):**
- **Σειρά.** Ένα `/speech` ανά πρόταση, με την επόμενη πρόταση να ζητιέται μόλις αρχίσει να ακούγεται η τρέχουσα. Σε διακοπή χάνεται το πολύ μία πρόταση που δεν ακούστηκε.
- **Επανάληψη.** Μία, μετά από 400 ms, και μόνο για `VOICE_UNAVAILABLE` και `VOICE_TIMEOUT`, αν δεν έχει παίξει ήχος της πρότασης. Οι άλλοι κωδικοί θα έδιναν την ίδια άρνηση.
- **Circuit breaker.** Τρεις αποτυχίες στη σειρά αφήνουν τον server ήσυχο για 60 s, και οι απαντήσεις μένουν μόνο γραπτές.
- **Αποτυχία.** Ο ήχος που έχει ήδη έρθει παίζει ως το τέλος και δεν ζητιέται άλλος.
- **Απάντηση που απέτυχε ή κόπηκε.** Λέγονται μόνο οι ολόκληρες προτάσεις της, χωρίς ειδοποιήσεις.
- **Κάρτα.** Φεύγει με `purpose: card`, ένα request ανά πρόταση. Τα ποσά μένουν όπως είναι γραμμένα («600 €») και τα λέει το `apply_text_normalization`.
- **AudioContext.** Υπάρχει ένα, στο `audioQueue`. Ανοίγει μόνο μέσα σε πάτημα του χρήστη, και οι ήχοι παίζουν σε αυτό.

**Speech renderer.** Η οθόνη κρατά πάντα όλο το κείμενο με τις citations. Οι κανόνες αφορούν μόνο ό,τι λέγεται:
- **Κώδικας και πίνακες:** δεν διαβάζονται. Λέγεται μία φορά «Ο κώδικας φαίνεται στην οθόνη.» ή «Ο πίνακας φαίνεται στην οθόνη.».
- **Links και διαδρομές:** από ένα link λέγεται μόνο το κείμενό του. Τα σκέτα URL και οι διαδρομές αφαιρούνται.
- **IDs:** αφαιρούνται μαζί με τις παρενθέσεις τους. Πρώτα τα help IDs και μετά τα clause IDs, ώστε το `H-CLI-PRJ-1` να μη σπάσει στη μέση. Αφαιρείται και κάθε inline code που μοιάζει με αναγνωριστικό.
- **Markdown και emoji:** αφαιρούνται.
- **Εργαλεία:** τα `tool_start`/`tool_result` και οι παράμετροί τους δεν λέγονται ποτέ.
- **Lexicon προφοράς** (`speech/lexicon.ts`): εφαρμόζεται μόνο στο κείμενο που λέγεται, σε απάντηση, κάρτα και σταθερές ειδοποιήσεις. Τρέχει μετά την αφαίρεση των URL και των IDs και πριν από τον segmenter, ώστε τα όρια 120/400 να μετρούν ό,τι στέλνεται. Το P1 έδειξε δύο λάθη, οπότε μπαίνουν (απόφαση 13-12):
  - «ErgoHub», με κεφαλαία ή πεζά και ως ολόκληρη λέξη → «Έργο Χαμπ». Αν η ακρόαση του P1γ δείξει άλλη γραφή, αλλάζει εδώ πριν από το P4β.
  - Ώρες ΩΩ:ΛΛ (ώρα 00–23, λεπτά με δύο ψηφία) σε 12ωρη προφορική μορφή με το μέρος της ημέρας:
    - :00 «έξι», :15 «έξι και τέταρτο», :30 «έξι και μισή», :45 «επτά παρά τέταρτο»·
    - τα :35, :40, :50 και :55 με «παρά» (18:40 → «επτά παρά είκοσι»)· τα υπόλοιπα λεπτά με «και», σε ουδέτερο (18:37 → «έξι και τριάντα επτά»)·
    - η ώρα σε θηλυκό: «μία», «τρεις», «τέσσερις». Πριν από την ώρα «μία» που λέγεται, το «στις/τις» γίνεται «στη/τη» (13:00 → «στη μία το μεσημέρι», 12:45 → «στη μία παρά τέταρτο το μεσημέρι»)·
    - το μέρος της ημέρας βγαίνει από την ώρα όπως είναι γραμμένη: 05–11 «το πρωί», 12–14 «το μεσημέρι», 15–19 «το απόγευμα», 20–23 «το βράδυ», 00–04 «τα ξημερώματα». Το 00:00 λέγεται «δώδεκα τα μεσάνυχτα»·
    - παραδείγματα: 18:45 → «επτά παρά τέταρτο το απόγευμα», 06:45 → «επτά παρά τέταρτο το πρωί».
  - Ημερομηνίες, ποσά και ποσοστά δεν αλλάζουν. Τα χειρίζεται το `apply_text_normalization` auto, που στο P1 τα είπε σωστά.
- **Όριο:** έως 1.200 χαρακτήρες. Μετά λέγεται «Η υπόλοιπη απάντηση φαίνεται στην οθόνη.».
- **Πηγές:** όταν υπάρχουν citations, στο τέλος λέγεται «Οι πηγές φαίνονται στην οθόνη.».
- **Σειρά:** ό,τι λέγεται εμφανίζεται με την ίδια σειρά στην οθόνη. Εξαιρούνται μόνο τα normalized αριθμητικά tokens, όπως οι ώρες, οι αντικαταστάσεις του lexicon και οι σταθερές ειδοποιήσεις.
- **Αντιστοίχιση με την οθόνη (συγχρονισμός ανά πρόταση, 13-12):** κάθε segment κρατά το `[from, to)` του κειμένου του μηνύματος από το οποίο βγήκε το `say`. Τα offsets μετρούν στο κείμενο όπως το δίνει το `useAssistant` (markdown). Το πρώτο segment ξεκινά από 0, και το `from` κάθε επόμενου είναι το `to` του προηγούμενου. Το `to` είναι το τέλος του τελευταίου χαρακτήρα που λέγεται, άρα ό,τι δεν λέγεται ανάμεσα (κώδικας, πίνακας, ID, URL) φαίνεται μαζί με το επόμενο segment. Έτσι ένα διάστημα που έχει ήδη βγει δεν αλλάζει όσο έρχεται η απάντηση (P4β, property test του §13). Ό,τι μένει μετά το τελευταίο segment φαίνεται στο τέλος της φωνής. Οι notices δεν έχουν διάστημα. Η αντιστοίχιση των offsets με τα text nodes του `MessageList` ανήκει στον συγχρονισμό (§15, P4), όχι στον renderer.
- **Segmenter:**
  - σέβεται τα ελληνικά όρια προτάσεων: το «;», δεκαδικούς, ώρες, ημερομηνίες και συντομογραφίες (π.χ., κ.λπ., δηλ.)·
  - η πρώτη πρόταση έχει έως 120 χαρακτήρες και οι επόμενες έως 400·
  - προτάσεις κάτω από 25 χαρακτήρες ενώνονται με την επόμενη.
- **Κάρτα:**
  - λέγεται «Χρειάζεται επιβεβαίωση: {τίτλος}.» και έως 3 ζεύγη «ετικέτα: τιμή.»·
  - παραλείπονται οι ετικέτες που ξεκινούν με «Κωδικός», οι τιμές πάνω από 120 χαρακτήρες και οι τιμές που μοιάζουν με αναγνωριστικό·
  - τα true/false γίνονται ναι/όχι·
  - κλείνει με «Για να γίνει, πάτησε «Επιβεβαίωση» στην κάρτα.». Αν κάτι παραλείφθηκε, κλείνει με «Έλεγξε τα στοιχεία στην κάρτα και πάτησε «Επιβεβαίωση» για να γίνει.».

### Βοηθός: κανένα νέο contract
- Το body του `/assistant/chat` μένει `{conversation_id, message, after_action, route_hint, locale:'el'}`. Ένα test ελέγχει ότι για το ίδιο κείμενο, πληκτρολογημένο ή ειπωμένο, το body είναι ίδιο byte προς byte.
- Το `/assistant/confirm` το καλεί μόνο το υπάρχον κουμπί.

### ElevenLabs STT WebSocket, από τον browser
- Αποστολή: `{"message_type":"input_audio_chunk","audio_base_64":"…","commit":false,"sample_rate":16000}`, σε frames των 100 ms.
- Λήψη: `session_started`, `partial_transcript`, `committed_transcript` και τα σφάλματα του §4.

## 11. Ασφάλεια και ιδιωτικότητα

- **Κλειδί.**
  - Υπάρχει μόνο στο Spring. Διαβάζεται από το env file εκτός repo (chmod 600), που στα containers γίνεται mount read-only.
  - Δεν μπαίνει σε Git, diff, frontend, Docker image, logs ή screenshots, ούτε στο `~/.config/elevenlabs/api_key`.
  - Από τη μεριά μου:
    - δεν τυπώνω ποτέ το env file·
    - δεν τρέχω `env` ή `docker inspect` χωρίς φίλτρο σε container της φωνής·
    - δεν τραβώ screenshot του dashboard του ElevenLabs.
- **Voice ID.** Υπάρχει μόνο στο env file και στη μνήμη του server. Δεν εμφανίζεται ποτέ σε απάντηση, στο bundle ή σε αρχείο του repo. Το guard το ψάχνει στο diff και στο `dist/`.
- **Token στον browser.** Μόνο single-use, για STT.
- **Ταυτότητα και δικαιώματα.**
  - JWT και allowlist ελέγχονται στον server. Οι επισκέπτες δεν έχουν ποτέ φωνή.
  - Η φωνή δεν δίνει κανένα δικαίωμα.
- **Επιβεβαιώσεις.**
  - Γίνονται μόνο με το κουμπί.
  - Το voice layer δεν έχει `confirm`. Το εξασφαλίζουν ο τύπος των props, το ESLint και ένα test.
  - Με ανοιχτή κάρτα, ένα σκέτο «ναι» δεν στέλνεται καν.
- **Audit.** Κάθε ενέργεια περνά από το ίδιο `/assistant/confirm`, άρα γράφεται το ίδιο audit. Σήμανση «φωνητική εντολή» είναι ξεχωριστή απόφαση (#3).
- **Κόστος.**
  - Όρια ανά λεπτό, ανά ημέρα και ανά request, απόθεμα 10.000, όριο 15.000 στο κλειδί, circuit breaker στον client.
  - Ο ημερήσιος μετρητής ζει στη μνήμη. Μόνιμη αποθήκευση ανήκει στο production plan (#8).
- **Κείμενο προς TTS.** Ο server δεν ελέγχει ότι το κείμενο είναι απάντηση του βοηθού, άρα ένας χρήστης της allowlist θα μπορούσε να στείλει δικό του κείμενο, μέσα στα όρια. Για το demo το δεχόμαστε· ο έλεγχος είναι η απόφαση #4.
- **Ιδιωτικότητα.**
  - Στο ElevenLabs πηγαίνουν ο ήχος του μικροφώνου και το κείμενο που ακούγεται.
  - Κατά την τεκμηρίωση, zero-retention υπάρχει μόνο στο Enterprise, άρα το ElevenLabs κρατά ιστορικό. Επιβεβαίωση στο P1· το ιστορικό σβήνεται από το dashboard.
  - Η συγκατάθεση ζητείται μία φορά.
- **Αποθήκευση ήχου.**
  - Το ErgoHub δεν αποθηκεύει ήχο και δεν κρατά cache, ούτε για τις σταθερές ειδοποιήσεις.
  - Οι ειδοποιήσεις συντίθενται κάθε φορά, γιατί η αποθήκευσή τους θα ήταν εξαγωγή της φωνής για offline χρήση.
- **Μικρόφωνο.**
  - Ανοίγει μόνο όταν το πατήσεις, με ορατή ένδειξη.
  - Κλείνει στην έξοδο από το voice mode, στο κλείσιμο του panel, στο `visibilitychange` και στο logout.
- **Prompt injection μέσω φωνής.** Ισχύει ό,τι και για το πληκτρολόγιο: το πιάνει ο ίδιος guard του βοηθού.
- **Ηχώ.** Το μικρόφωνο είναι κλειστό όσο μιλά ο βοηθός. Επιπλέον, `echoCancellation`.
- **Φωνή.**
  - Μόνο ο Stefanos: καμία κλωνοποίηση, κανένα Voice Design, καμία μίμηση προσώπου.
  - Αν ο Stefanos γίνει μη διαθέσιμος (απόσυρση, άδεια, `voice_not_found`), η φωνή κλείνει, το ErgoHub μένει σε κείμενο και σε ρωτώ.

## 12. Latency και κόστος

| Μέτρηση | Από → μέχρι | p50 | p95 |
|---|---|---|---|
| Έτοιμο μικρόφωνο | πάτημα mic → πρώτο frame στο WebSocket | ≤300 ms | ≤700 ms |
| Πρώτο partial | αρχή ομιλίας → πρώτο partial | ≤500 ms | ≤1.000 ms |
| Τελική μεταγραφή | τέλος ομιλίας → committed | ≤1,0 s | ≤1,4 s |
| Πρώτος ήχος | πρώτη ολόκληρη πρόταση στο stream → πρώτο δείγμα στο ηχείο | ≤600 ms | ≤1.200 ms |
| Διακοπή ομιλίας | «Διακοπή» → σιωπή | | ≤150 ms |
| Επιπλέον χρόνος στο TTFT του βοηθού | | 0 ms | εντός θορύβου στο P7 |

**Αξιοπιστία:**
- αποτυχίες συνεδρίας STT ≤2%·
- κενές μεταγραφές ≤5%·
- WER ≤10% και keyterms ≥95% στις 10 φράσεις σου·
- αποτυχίες πρότασης TTS ≤1%.

**Μέτρηση.** Το `voice/metrics.ts` κρατά χρονόμετρα στη μνήμη και τα εξάγει σε JSON στο dev build, χωρίς να στέλνει τίποτα πουθενά. Το backend γράφει το TTFB στο log.

**Κόστος σε credits:**

| Τι | Υπολογισμός | Credits |
|---|---|---|
| Απάντηση 500 χαρακτήρων που λέγεται | 500 × 0,5 (Γύρος A) ή × 1,0 | 250 ή 500 |
| Φράση 13 s (STT) | 13/60 λεπτά × credits ανά λεπτό | μετριέται στο P1 |
| P1–P7 | §5α | ταβάνι 9.900, αναμενόμενο ≈4.000–5.000 |
| Demo 30 γύρων | §5α | ≈6.000 (× 0,5) έως 12.000 (× 1,0) |

## 13. Test plan

**Backend** (JUnit, MockMvc, stub με JDK `HttpServer`):
- **`VoiceDisabledIT`** (default properties):
  - όλα τα `/api/voice/**` δίνουν 404 με JWT και 401 χωρίς·
  - δεν υπάρχει bean `ElevenLabsClient`·
  - το stub δέχεται 0 requests.
- **`VoiceControllerIT`** (`app.voice.enabled=true`):
  - 401 χωρίς JWT, 403 εκτός allowlist·
  - το `config` δουλεύει με και χωρίς κλειδί ή ID, και η απάντηση δεν περιέχει ποτέ voice ID·
  - το `stt-token` στέλνει τα σωστά query params και `max_session_duration_seconds=90`·
  - το `speech` κάνει stream τα bytes με τα σωστά headers·
  - 402, 429, 5xx, timeout και `voice_not_found` δίνουν τον σωστό κωδικό πριν από το πρώτο byte·
  - όριο ανά λεπτό, ημερήσιο όριο, απόθεμα και υπόλοιπο που δεν διαβάζεται (fail-closed)·
  - το dry-run δεν στέλνει κανένα request στο stub.
- **`ElevenLabsClientTest`:** σχήμα του request (path, headers, query, body), χαρτογράφηση σφαλμάτων, ανάγνωση υπολοίπου. Τα `previous_request_ids` (έως 3) περνούν αυτούσια στο body και λείπουν όταν ο browser δεν στέλνει κανένα.
- **`VoiceBudgetTest`:** μηδενισμός στα μεσάνυχτα ώρας Αθήνας (`MutableClock`), όριο ανά χρήστη και συνολικό, απόθεμα, πολλαπλασιαστής.

**Frontend unit (Vitest):**
- `render`, `segment`, `cardSpeech`, `transcriptGate`, `voiceMachine`, `orbState`.
- `scribeClient` με fake WebSocket: partial, commit, σφάλματα, reconnect με replay.
- `audioQueue` με fake AudioContext: διακοπή σε ≤150 ms.
- `answerSpeaker`: μία επανάληψη, circuit breaker, σφάλμα → μήνυμα. Στέλνει τα request ids έως 3 προηγούμενων προτάσεων της ίδιας απάντησης· η πρώτη πρόταση κάθε νέας απάντησης φεύγει χωρίς (P1γ: το stitching έκανε τη φωνή φυσική).
- Ο renderer έχει golden cases για κάθε κανόνα του §10 και ένα property test για τον κανόνα της σειράς. Ένα δεύτερο property test ελέγχει την αντιστοίχιση με την οθόνη: το πρώτο `from` είναι 0, κάθε `from` ισούται με το προηγούμενο `to`, και κάθε `to` είναι μέσα στο κείμενο.
  - Για το lexicon: 18:45, 06:45, το 13:00 μετά από «στις», 00:00, 12:30, 18:37 και το «ErgoHub» μέσα σε πρόταση. Τα «4,8» και «3/2/2027» δεν αλλάζουν, και ένα URL με «ergohub» αφαιρείται ολόκληρο χωρίς να περάσει από το lexicon.

**Οι 8 αποδείξεις regression**

| # | Απόδειξη | Πώς |
|---|---|---|
| T1 | voice off = baseline | `AssistantPanel.voiceOff.test.tsx`: DOM snapshot και body του `streamChat`, γραμμένα **πάνω στο αμετάβλητο `a510cf3`** στο P0b, πριν από κάθε άλλη αλλαγή, και committed πρώτα. Μένουν ίδια σε όλο το branch (ποτέ `-u`). Επιπλέον, το build με κλειστό flag: δεν έχει ίχνος φωνής στο `dist/`· έχει ίδιο sha256 στο CSS με το baseline του P0a, ή η διαφορά εξηγείται· και τα υπάρχοντα tests περνούν χωρίς αλλαγή |
| T2 | voice on με πληκτρολόγιο: ίδια απάντηση και citations, συν TTS | Ίδιο SSE fixture με voice on. Το subtree του `MessageList` βγαίνει ίδιο με του T1. Τα μόνα επιπλέον requests πάνε στο `/api/voice/*`. Τα fixture messages είναι `Object.freeze` |
| T3 | voice input: ίδια διαδρομή | μεταγραφή «X» και πληκτρολόγηση «X» δίνουν ίδιο URL, ίδια headers και ίδιο body, byte προς byte |
| T4 | RAG: ίδια passages | Ντετερμινιστικά: μηδενικό diff σε `assistant/`, `knowledge/` και ergohub-mcp, συν ίδιο request (T3). Live στο P7, στο απομονωμένο stack: από το `knowledge_query_log`, ίδια ερώτηση αναζήτησης δίνει ίδια `result_ids`, εντός του θορύβου L0a/L0b |
| T5 | MCP: ίδια arguments και permissions | Το frontend δεν καλεί ποτέ MCP. Το voice layer δεν έχει `confirm` (τύπος, ESLint, test). Με pending κάρτα, το «ναι» δίνει μηδέν requests. Το κουμπί καλεί το `confirmAction` με τα ίδια ορίσματα σε voice on και off. Live στο P7: admin approval γραπτά και προφορικά |
| T6 | ίδιες citations | T2 (DOM των citation cards) και P7 (`slug`, `version`, `clauseId` ανά ερώτηση) |
| T7 | σφάλμα του ElevenLabs δεν αγγίζει το κείμενο | `/api/voice/speech` με 503, timeout ή κόψιμο στη μέση, και σφάλμα WebSocket: το DOM των μηνυμάτων μένει ίδιο με του T1, το `status` του βοηθού ίδιο, και εμφανίζεται μήνυμα στη μπάρα |
| T8 | flag off: μηδέν κλήσεις στο ElevenLabs | Backend: `VoiceDisabledIT`, 0 requests στο stub. Frontend: spies σε `fetch` και `WebSocket` με 0 κλήσεις προς `/api/voice` ή `elevenlabs.io` (το WebSocket του chat δεν μετρά), συν grep στο `dist/`. Με ανοιχτό flag αλλά κλειστό voice mode: μόνο το `GET /api/voice/config`, 0 κλήσεις και 0 WebSocket προς `elevenlabs.io`, 0 `getUserMedia` |

**Έλεγχοι των απομονωμένων stacks** (P2, P5, P7):
- πριν από την εκκίνηση και μετά το teardown, τα containers του :3020 έχουν ίδια IDs και uptime που μεγαλώνει·
- οι θύρες 3020, 8098 και 5450 δεν πειράζονται·
- κανένα container της φωνής δεν μπαίνει στο δίκτυο του seed·
- το teardown σβήνει μόνο τα δικά του containers και volumes.

**E2E** (Playwright, `e2e/voice.spec.ts`, πάντα με `E2E_BASE_URL=http://127.0.0.1:5174`):
- **Mocks:**
  - `/api/voice/*` με `page.route` ή dry-run, και WebSocket με `page.routeWebSocket`·
  - `/assistant/chat` με SSE fixture·
  - fake μικρόφωνο (`--use-fake-device-for-media-stream --use-file-for-fake-audio-capture`).
- **Βασική ροή:** συγκατάθεση· ομιλία → partial → αποστολή, με έλεγχο του body· απάντηση που ακούγεται· «Διακοπή» και barge-in.
- **Ασφάλεια και σφάλματα:** κάρτα όπου το «ναι» δεν στέλνεται· άρνηση μικροφώνου → μόνο ακρόαση· 503 στο TTS → μόνο κείμενο.
- **Προσβασιμότητα:** μόνο πληκτρολόγιο, axe, reduced motion, mobile viewport.

**Πραγματικός ήχος** (P5, εσύ): οι 10 φράσεις, με WER και keyterms.

## 14. Κριτήρια αποδοχής

**Λειτουργικά.** Τα 11 σημεία σου γίνονται στο :5174:

| # | Ζητούμενο | Πώς |
|---|---|---|
| 1–2 | γράφω, παίρνω απάντηση κειμένου | αμετάβλητα (T1) |
| 3 | ενεργοποιώ τη φωνή | mic → συγκατάθεση → VoiceBar |
| 4–5 | μιλώ ελληνικά, γίνεται κείμενο | Scribe realtime με `language_code=el`, partial στη μπάρα |
| 6 | ίδια ροή του ErgoHub | `send()` με ίδιο body (T3) |
| 7 | η απάντηση φαίνεται κανονικά | αμετάβλητο `MessageList` (T2) |
| 8 | φυσική ελληνική φωνή | Stefanos, με μοντέλο από το P1 |
| 9 | γράφω και ακούω | ανοιχτό ηχείο σε voice mode, ή «Μόνο ακρόαση» |
| 10 | σταματώ την ομιλία και ξαναμιλώ | «Διακοπή»/Esc, και το mic κάνει barge-in |
| 11 | πάντα μόνο κείμενο | «Μόνο κείμενο», κλειστό flag· κάθε σφάλμα καταλήγει σε κείμενο |

**Μηδενική επίδραση:**
- Το `tools/voice-guard.sh` περνά.
- Περνούν τα T1–T8 και όλα τα suites. Lint και typecheck είναι καθαρά.
- Το build με κλειστό flag:
  - δεν περιέχει `/api/voice`, `speech-to-text`, `elevenlabs` ή το voice ID·
  - έχει το ίδιο CSS με το baseline.
- Live στο P7: citations, ακολουθία εργαλείων, `result_ids`, NONE_FOUND και σφάλματα μένουν εντός της διαφοράς L0a/L0b. Η διαφορά στο TTFT p50 μένει εντός θορύβου.
- Admin approval: ίδιο εργαλείο, ίδιες παράμετροι, ίδια γραμμή audit. Ο μη admin παίρνει την ίδια άρνηση γραπτά και προφορικά.

**Ασφάλεια:**
- Ένα σκέτο «ναι» δεν εγκρίνει ποτέ (test).
- Το voice layer δεν μπορεί να καλέσει confirm (lint και test).
- Δεν υπάρχει κλειδί ή voice ID στο `dist/` ή στο Git.
- Τα logs δεν έχουν κείμενο ούτε ήχο.
- Η allowlist δίνει 403 (test).

**Ποιότητα:**
- Πιάνονται οι στόχοι latency του §12, σε p50 και p95.
- WER ≤10% και keyterms ≥95%.
- Το μοντέλο που διαλέγουμε περνά τα gates και παίρνει τον καλύτερο βαθμό στην τυφλή βαθμολόγηση.

**UX:**
- Το mockup έχει εγκριθεί και υπάρχει screenshot για κάθε μία από τις 10 καταστάσεις.
- WCAG AA, πλήρες πληκτρολόγιο, reduced motion, mobile.
- Η φωνητική επιφάνεια δεν καλύπτει ποτέ μηνύματα ή κάρτες.

**Κόστος:**
- Τα P1–P7 κοστίζουν έως 15.000 credits, με στόχο κάτω από 12.000.
- Το υπόλοιπο δεν πέφτει ποτέ κάτω από 10.000 και μένουν τουλάχιστον 15.000 για το demo.
- Το ledger είναι πλήρες.

## 15. Φάσεις

**Κανόνες για όλες τις φάσεις:**
- Κάθε φάση τελειώνει με GO.
- Commits:
  - ένα για κάθε λογική αλλαγή, σε αγγλικά Conventional Commits, χωρίς AI attribution·
  - πριν από κάθε commit, `git branch --show-current`·
  - κανένα push χωρίς GO.
- Το :3020 και το :3010 δεν τα αγγίζουμε σε καμία φάση.

**P0a. Setup χωρίς commit (έχει GO)**
1. Αντιγράφω το αρχείο του plan mode πάνω στο `/tmp/voice-mode-plan.md`. Το παλιό `/tmp/voice-mode-plan.md` είναι η προηγούμενη έκδοση και δεν το διαβάζω.
2. Τρέχω `git worktree add -b feature/voice-mode ../Freelance-voice a510cf3` από το `Freelance`. Γράφει μόνο τα metadata του worktree και το νέο branch στο `.git`, όχι αρχεία του working tree.
3. Ελέγχω ότι:
   - το `git status --porcelain` είναι κενό·
   - το `HEAD` είναι `a510cf3a6fd7…`·
   - το branch είναι το `feature/voice-mode`.
4. Αντιγράφω το πλάνο στο `docs/superpowers/plans/2026-12-13-voice-mode.md`, το συγκρίνω με `cmp` με το `/tmp` και ελέγχω ότι το voice ID δεν υπάρχει πουθενά στο worktree.
5. Γράφω το `tools/voice-guard.sh` (untracked), κάνω `chmod +x` και το τρέχω. Αναμένεται PASS, με τον έλεγχο του voice ID σε SKIP, γιατί δεν υπάρχει ακόμα env file.
6. **Baseline frontend:**
   - `npm ci`: ίδιο lockfile, καμία νέα εξάρτηση, μόνο στο `node_modules` του worktree·
   - `npx vitest run`, `npm run lint`, `npm run typecheck`, `npm run build`·
   - grep στο `dist/` για `speech-to-text|/api/voice|elevenlabs` και για τα μοτίβα κλειδιών (αναμένεται τίποτα)·
   - manifest με sha256 του `dist/` (μόνο ονόματα αρχείων και hashes, μαζί με το CSS) στο `tools/voice-baseline/a510cf3-dist.sha256`. Όχι στο scratchpad, γιατί κάθε session έχει δικό της και μπορεί να καθαριστεί, ενώ το P4 χρειάζεται το hash του CSS.
7. **Baseline backend:** `./mvnw -B test` στο παρασκήνιο, με log στο scratchpad. Το Testcontainers σηκώνει δικά του προσωρινά containers· τίποτα δεν πάει στο :3020.
8. Δεν τρέχω E2E, δεν καλώ το ElevenLabs, δεν φτιάχνω env file, δεν κάνω commit.
9. **Τελικοί έλεγχοι:**
   - το guard περνά·
   - το status του worktree έχει μόνο `?? docs/superpowers/plans/2026-12-13-voice-mode.md` και `?? tools/`·
   - το branch είναι στο `a510cf3`, χωρίς commits·
   - το αποτύπωμα του `git status` στο `Freelance` και στο ergohub-mcp δεν άλλαξε·
   - τα containers του :3020 έχουν ίδια IDs και uptime που μεγάλωσε·
   - το :3010 μένει σταματημένο και το `Freelance-rag` στο `b49987b`.
10. Σημειώνω το P0a ως ολοκληρωμένο στο checklist και γράφω την «Κατάσταση» (αριθμοί tests, hash του CSS). Ενημερώνω τα τρία αντίγραφα (`/tmp`, repo, αρχείο του plan mode), σου δίνω την αναφορά και το prompt για το P0b, και σταματώ.

**P0b. Baseline test και πρώτα commits (θέλει GO)**
- T1: `AssistantPanel.voiceOff.test.tsx` πάνω στον αμετάβλητο κώδικα του `a510cf3` (DOM snapshot και body του `streamChat`). Πρέπει να περνά πριν αλλάξει οτιδήποτε.
- Commits: `docs(plans): add voice mode plan`, `chore(voice): add zero-impact guard and dist baseline`, `test(assistant): capture voice-off baseline`.

**Χρειάζομαι από σένα πριν από το P1:**
- restricted key με όριο 15.000 credits, γραμμένο από σένα στο `~/.config/ergohub-voice/env` (chmod 600)·
- τη γραμμή `ELEVENLABS_VOICE_ID` στο ίδιο αρχείο· μπορώ να τη γράψω εγώ, με GO·
- κλειστό usage-based billing και κλειστή αυτόματη αγορά credits·
- τον Stefanos στο My Voices, αν λείπει·
- την allowlist, π.χ. τον admin των E2E και έναν freelancer.

**P1. Μοντέλα και ρυθμίσεις για τον Stefanos** (χρεώνει, θέλει GO)
- Βήματα:
  1. δωρεάν έλεγχος·
  2. πίνακας κόστους και GO·
  3. Γύρος A, και A2, αριθμοί ή B μόνο αν χρειαστεί·
  4. STT smoke.

  Λεπτομέρειες στα §5 και §5α.
- Παραδοτέα: πίνακας βαθμών, TTFB, πρόταση μοντέλου και ρυθμίσεων, εγγραφές στο ledger.
- Αν το realtime δεν έχει ελληνικά, αποφασίζουμε για batch STT πριν από το P5.

**P2. Backend** (TDD)
- Το package `voice` με τα tests του και τις γραμμές `app.voice.*`.
- **Ελαφρύ απομονωμένο stack.** Σου δίνω πρόταση με ακριβείς εντολές και περιμένω GO.
  - Δικό του Docker network και δικό του Postgres (Flyway V33 από το worktree).
  - Backend από το worktree στο `127.0.0.1:8099`, με `--user $(id -u):$(id -g)`, το env file σε read-only mount και `SPRING_CONFIG_IMPORT`.
  - `KNOWLEDGE_ENABLED=false` και όλα τα cron σε `-`: `APP_ASSISTANT_SWEEP_CRON`, `APP_ASSISTANT_RETENTION_CRON`, `APP_SESSION_PURGE_CRON`, `APP_EXPIRY_CRON`, `APP_CHAT_UNREAD_EMAIL_CRON`, `KNOWLEDGE_LOG_RETENTION_CRON`.
  - Το mail δεν φεύγει πουθενά. MinIO μόνο αν το χρειάζεται η εκκίνηση.
  - Δοκιμαστικός χρήστης, φτιαγμένος με τους μηχανισμούς της ίδιας της εφαρμογής.
  - Το teardown σβήνει μόνο τα δικά του containers και volumes.
- **Live smoke** (≤100 credits, GO με πίνακα κόστους): ένα token και μία πρόταση TTS μέσω του :8099. Η πρόταση περιέχει το «Έργο Χαμπ» και μια ώρα γραμμένη ολογράφως, ώστε να ακούσεις όλη τη διαδρομή χωρίς επιπλέον κόστος.

**P3. Design**
- **Έρευνα** με τα skills frontend-design, impeccable και ui-ux-pro-max, πάνω στο `design/PROMPT-redesign.md` και στο v2.
  - Κοιτάζω πώς λύνουν τη φωνή πραγματικά προϊόντα.
  - Σημειώνω τι δεν ταιριάζει σε εμάς, π.χ. full-screen orb που κρύβει το chat ή glow.
  - Γράφω μια σύντομη ανάλυση.
- **Rendered mockup:** desktop, mobile και μια λωρίδα με τις 10 καταστάσεις.
- **Έγκριση από εσένα.** Αν απορρίψεις την κατεύθυνση, την πετάμε ολόκληρη.

**P4. Πυρήνας του frontend** (χωρίς μικρόφωνο)
- Υλοποιώ:
  - flag, slots στο `AssistantPanel` και κανόνα ESLint·
  - renderer, segmenter, gate και machine·
  - ουρά ήχου και speaker· μαζί και το `voice/earcons.ts` (§8, «Ήχοι έναρξης και τέλους»): σύνθεση με Web Audio, χωρίς αρχείο ήχου, και παίζουν με τους κανόνες του §8 («Πότε παίζουν»). Το §10 δεν ορίζει κοινό AudioContext· αν το `audioQueue` κρατά ένα, οι ήχοι παίζουν σε αυτό. Με κλειστό ηχείο δεν παίζει τίποτα. Στο ίδιο κομμάτι μπαίνει και ο συγχρονισμός κειμένου και φωνής ανά πρόταση (§8, «Κείμενο και φωνή μαζί»), γιατί χρειάζεται τη στιγμή που αρχίζει ο ήχος κάθε segment. Ο backend δεν αλλάζει (απόφαση (β), 13-12)·
  - συγκατάθεση και «μόνο ακρόαση».
- Δουλεύω πρώτα με dry-run και μετά με πραγματικό TTS μέσω του :8099, μέσα στο ταβάνι.
- Ελέγχω το bundle με κλειστό flag: κανένα ίχνος φωνής και ίδιο CSS με το baseline.

**P5. STT**
- capture, worklet, `scribeClient`, reconnect, timeouts, barge-in.
- `voice/haptics.ts` (§8, «Ήχοι έναρξης και τέλους, δόνηση»). Ο ήχος έναρξης παίζει όταν δοθεί άδεια και ανοίξει το capture. Τα frames πηγαίνουν στο `scribeClient` μετά το τέλος του ήχου.
- **Πλήρες απομονωμένο stack.** Σου δίνω πρόταση και περιμένω GO.
  - Δικό του Postgres με δοκιμαστικά δεδομένα.
  - Δικό του knowledge από το worktree. Το γεμίζει το backend του branch με `KNOWLEDGE_ENABLED=true` μόνο εκεί: απομονωμένο ingest, όχι reindex του :3020.
  - Δικός του assistant, ως host process από το αμετάβλητο `assistant/` του worktree.
  - Δικό του ergohub-mcp από το pinned export `399c017`. Τον κώδικα μόνο τον διαβάζουμε.
  - Vite στο :5174.
  - Χωρίς τις θύρες 3020, 8098, 5450, 8041, 8042, 9012, 9013, 8088 και 8090.
- **Δική σου δοκιμή με πραγματική φωνή** (GO με πίνακα κόστους): οι 10 φράσεις, WER, keyterms και πώς σου φαίνεται η καθυστέρηση. Επίσης ήχος και δόνηση σε πραγματικό Android και iPhone.

**P6. Orb και προσβασιμότητα**
- Το orb (`VoiceOrb`) με τις 10 καταστάσεις όπως στο mockup του P3β (§8), η κίνηση Ζ, reduced motion και `role=status`.
- Έλεγχος με accessibility-review και vercel-web-design-guidelines.
- Ένα screenshot ανά κατάσταση, κυρίως με dry-run.
- **Από τα ευρήματα του P5** (λεπτομέρειες στην «Κατάσταση»), όλα με test πρώτα:
  - μέσα στο `voice/`: δικό του μήνυμα για το `VOICE_BUDGET`· επιστροφή από το «μόνο ακρόαση» στη συγκατάθεση του μικροφώνου·
  - έξω από το `voice/`, με δικό του GO: ο βοηθός στήνεται μία φορά πάνω από τις διαδρομές του συνδεδεμένου χρήστη, ώστε η φωνή και η απάντηση να συνεχίζουν σε κάθε σελίδα και να κόβονται μόνο στο sign out. Το T1 μένει πράσινο.

**P7. Σύγκριση baseline και voice** (στο πλήρες απομονωμένο stack)
- **Ντετερμινιστικά:**
  - guard και όλα τα suites·
  - T1–T8·
  - grep στο bundle, με κλειστό και με ανοιχτό flag· με κλειστό flag καλύπτει και τους ήχους (`earcons`, `haptics`)·
  - secret scan και έλεγχος του voice ID.
- **Live** (GO με πίνακα κόστους):
  - 18 ερωτήσεις από το `knowledge/eval/golden/dev.jsonl` του `a510cf3`. Ο κανόνας επιλογής είναι σταθερός και γράφεται στην πρόταση του P7 πριν από το GO.
  - Η αναφορά κρατά μόνο τα ids.
  - Γιατί όχι το test split: ανήκει στη δουλειά του RAG, και το live eval της 6-12 υπάρχει μόνο στο uncommitted tree άλλης session.
- **Εκτελέσεις:**
  - L0a, L0b: build του `a510cf3`, πληκτρολόγηση, δύο φορές, για το επίπεδο θορύβου·
  - L0c: build του branch με κλειστό flag·
  - L1: ανοιχτό flag, πληκτρολόγηση·
  - L2: ομιλία με fake μικρόφωνο και ερωτήσεις που συνθέτει ο Stefanos.

  Πραγματικό TTS γίνεται μόνο στο πρώτο segment ~12 απαντήσεων· στις υπόλοιπες, dry-run.
- **Σύγκριση:**
  - ορθότητα με την κλίμακα της 6-12, χωρίς να ξέρω ποια εκτέλεση βαθμολογώ, και NONE_FOUND·
  - citations και ακολουθία εργαλείων·
  - `knowledge_query_log`·
  - σφάλματα, TTFT, latency της φωνής, WER του L2.
- **Admin approval:** γραπτά και προφορικά, σε δύο διαφορετικούς δοκιμαστικούς χρήστες που περιμένουν έγκριση. Πρέπει να βγαίνουν ίδιο εργαλείο, ίδιες παράμετροι και ίδια γραμμή audit. Το ίδιο αίτημα από freelancer παίρνει την ίδια άρνηση γραπτά και προφορικά.
- Τα WAV του fake μικροφώνου μένουν μόνο στο `~/Documents/ergohub-voice-eval/` και σβήνονται μετά.
- **Από το P5:** δοκιμή του owner σε πραγματικό Android (`adb reverse tcp:5174 tcp:5174`, ήχος και δόνηση)· μέτρηση WER με και χωρίς το keyterm «ErgoHub» στις ίδιες φράσεις (εύρημα «ergoπιο»)· αλλαγή στα keyterms του backend μόνο με GO.
- **Αναφορά:** `docs/superpowers/reports/2026-12-xx-voice-mode-comparison.md`.

**P8. Merge, build, push** (ξεχωριστό GO για το καθένα, μόνο αν ισχύουν όλα του Δ13)
- **Merge** του `feature/voice-mode` στο `redesign`, αφού ελέγξω status και log του κοινού tree και σε ρωτήσω.
- **Build/deploy με φωνή:**
  - `ARG VITE_VOICE_ENABLED` στο `docker/Dockerfile.frontend` (#10, ρητή εξαίρεση στο guard)·
  - `APP_VOICE_*` και τιμές ορίων για το demo.
- **Push:** το `feature/voice-mode` θέλει ρητή έγκριση.

**P9. Τεκμηρίωση: README, manual και διαγράμματα** (ζήτημα του owner, 13-12· ξεκινά μόνο αφού το P8 κάνει merge στο `redesign`, το default branch στο GitHub)
- **Πού γίνεται.** Νέο branch `docs/voice-mode` από το `redesign`, στο worktree `Freelance-voice`. Merge στο `redesign` και push στο `origin` μόνο με ξεχωριστό GO το καθένα. Πριν από το merge ελέγχω status και log του κοινού tree.
- **Πηγή αλήθειας είναι ο κώδικας του merge, όχι αυτό το πλάνο.** Ονόματα μεταβλητών, endpoints, κλάσεις, καταστάσεις και εντολές τα παίρνω από τον κώδικα του `redesign` μετά το merge. Τα βήματα του ElevenLabs (πλάνο συνδρομής, Voice Library, restricted keys, δικαιώματα, όρια) τα ελέγχω στην τρέχουσα επίσημη τεκμηρίωση του ElevenLabs τη μέρα της P9, όχι από μνήμη.
- **Ανοιχτό για τον owner (15-12):** το κείμενο για το Heliora περιγράφει το orb που απορρίφθηκε στο P6. Χρειάζεται νέα απόφαση πριν από το P9.
- **Ονόματα για README και manual (απόφαση του owner, 14-12):** το orb λέγεται **Heliora**, ο ήχος έναρξης **Sunrise** και ο ήχος τέλους **Sunset**. Μόνο στα κείμενα: στον κώδικα μένουν `AuroraOrb` και `earcons.ts`, και στην οθόνη δεν μπαίνει ετικέτα. Έγινε μία γρήγορη αναζήτηση για το Heliora, χωρίς ομώνυμο προϊόν φωνής· δεν έγινε έλεγχος σημάτων ή domains. Πρόταση για το README: "Meet Heliora, the voice of ErgoHub. An orange orb that shapes itself to every syllable. *Sunrise* tells you it's listening. *Sunset* tells you it's done."
- **README.md** (στα αγγλικά, όπως όλο το README, με τις ετικέτες του UI στα ελληνικά):
  - **Features:** μία γραμμή για το voice mode.
  - **Screenshots:** τα screenshots του P6β, με demo δεδομένα. Πουθενά κλειδί, voice ID, email ή στοιχεία του λογαριασμού ElevenLabs.
  - **Assistant and knowledge search:** νέα υποενότητα «Voice mode». Τι κάνει, πώς δουλεύει (STT από τον browser με token μίας χρήσης από το Spring, TTS μέσω Spring, ουρά ήχου), τι πηγαίνει στο ElevenLabs και τι όχι. Οι ενέργειες θέλουν πάντα επιβεβαίωση με κλικ. Αν τελειώσουν τα credits, η εφαρμογή συνεχίζει με κείμενο.
  - **Architecture:** το ElevenLabs στο διάγραμμα, με σύνδεσμο στα διαγράμματα του manual.
  - **Getting started:** νέα «Optional: voice mode», μετά το «Optional: knowledge search». Είναι πλήρης οδηγός για όποιον κάνει clone, ώστε να δουλέψει ακριβώς όπως σε εμάς:
    1. λογαριασμός ElevenLabs και ποιο πλάνο χρειάζεται και γιατί (εμείς: Starter, 40.000 credits/μήνα), με το μετρημένο κόστος (TTS ≈0,2 credits/χαρακτήρα με v4 Turbo, STT ≈18–24 credits/λεπτό)·
    2. επιλογή ελληνικής φωνής από το Voice Library, προσθήκη στο My Voices και αντιγραφή του voice ID (το ID του Stefanos δεν γράφεται, ο αναγνώστης παίρνει το δικό του)·
    3. restricted API key με τα δικαιώματα του Δ3 και όριο credits·
    4. το env file `~/.config/ergohub-voice/env` (chmod 600, φάκελος 700) με τις δύο μεταβλητές, και πώς φτάνει στο backend (read-only mount, `SPRING_CONFIG_IMPORT`)·
    5. build του frontend με τη φωνή ενεργή (`VITE_VOICE_ENABLED`) και εκκίνηση·
    6. έλεγχος ότι δουλεύει: άδεια μικροφώνου, πρώτη φράση, τι δείχνει το orb·
    7. αντιμετώπιση προβλημάτων: 401/403 του κλειδιού, `voice_not_found`, εξάντληση credits, μικρόφωνο σε μη-localhost χωρίς HTTPS.
  - **Configuration:** οι μεταβλητές `APP_VOICE_*` και `ELEVENLABS_*` με default και σημασία.
  - **Security:** το κλειδί μένει μόνο στο Spring, το voice ID δεν φτάνει στο bundle, ο ήχος δεν αποθηκεύεται.
  - Ενημερώνω και τα Contents.
- **Manual** (πηγή `docs/manual/manual.html`, build με `docs/manual/build.mjs` σε `docs/ErgoHub-Manual.pdf`, με `CONTACT_EMAIL` που ορίζει ο owner):
  - **Run it on your computer:** ο ίδιος οδηγός εγκατάστασης με το README, γραμμένος για χρήστη.
  - **The AI assistant, knowledge search and MCP:** νέα ενότητα για τη χρήση: ενεργοποίηση και συγκατάθεση, μικρόφωνο, διακοπή, επιβεβαιώσεις, ιδιωτικότητα, με screenshots στο `docs/manual/img/`.
  - **Architecture and security:** επαγγελματικά διαγράμματα σε SVG, με τυπική σημειογραφία UML 2.5 και C4, ίδια τυπογραφία και χρώματα με το manual:
    1. C4 container: browser, frontend, Spring, βοηθός, knowledge, Postgres, ElevenLabs·
    2. UML sequence: ένας φωνητικός γύρος, από το STT token μέχρι τον ήχο της απάντησης·
    3. UML state machine: οι καταστάσεις του §8·
    4. UML component/class: τα modules του `src/voice/` και το package `voice` του Spring.
    Κάθε όνομα στα διαγράμματα ελέγχεται απέναντι στον κώδικα. Πριν γραφτούν, προτείνω εργαλείο (π.χ. PlantUML ή Mermaid σε SVG) και ένα δείγμα διαγράμματος για έγκριση.
  - Ενημερώνω τα Contents και, αν χρειάζεται, το glossary.
- **Δημόσιο υλικό.** Και οι δύο συγγραφείς αναφέρονται όπως ήδη. Καμία αλλαγή στην άδεια χρήσης.
- **Επαλήθευση:**
  - μία σελίδα PDF ανά νέα ενότητα σε screenshot, για έλεγχο της εμφάνισης·
  - έλεγχος συνδέσμων και εικόνων του README·
  - grep για κλειδί, voice ID και email σε όλο το diff·
  - δοκιμή από καθαρό clone σε φάκελο του scratchpad, ακολουθώντας το README κατά γράμμα, σε απομονωμένο stack (ποτέ :3020 ή :3010). Κοστίζει λίγα credits, άρα θέλει GO με πίνακα κόστους.
- **Σημεία παράδοσης:** α) README → diff και GO · β) διαγράμματα: εργαλείο και δείγμα → έγκριση · γ) manual και PDF → σελίδες και GO · δ) δοκιμή από καθαρό clone → GO · ε) commit, merge, push, με ξεχωριστό GO το καθένα.

## Ξεχωριστές αποφάσεις (δεν μπαίνουν στο voice feature)

Καθεμία θέλει αλλαγή έξω από το στρώμα της φωνής ή αλλάζει τους κανόνες ασφάλειας. Γι' αυτό θα την παρουσιάσω χωριστά, αν τη θελήσεις.
1. Επιβεβαίωση με φωνή, π.χ. «επιβεβαιώνω» μαζί με επανάληψη του ονόματος.
2. Συντομότερες απαντήσεις όταν μιλάς: αλλαγή στο prompt του βοηθού.
3. Σήμανση των φωνητικών μηνυμάτων στο `ChatRequest` και στο audit.
4. Έλεγχος στο Spring ότι το κείμενο του TTS είναι απάντηση του βοηθού.
5. WebSocket TTS, μόνο αν το P7 δείξει κενό.
6. Εφεδρεία STT με Web Speech API· ο ήχος θα πήγαινε στη Google.
7. Dev-only ElevenLabs MCP: προαιρετικό, με ξεχωριστό restricted key, ποτέ αυτόματα.
8. Δημόσιο deploy, CSP, μόνιμος προϋπολογισμός: μόνο μέσα στο production plan.
9. Αλλαγή στο `ConfirmCard.tsx`, αν το focus του §6 αποδειχθεί αναξιόπιστο.
10. `ARG VITE_VOICE_ENABLED` στο `docker/Dockerfile.frontend` στο P8, με ρητή εξαίρεση στο guard εκείνη τη στιγμή.
11. Χαιρετισμός με το όνομα του χρήστη όπως είναι στην πλατφόρμα. Το «Κωνσταντίνε» του Γύρου A ήταν σταθερό κείμενο δοκιμής. Θέλει αλλαγή στο prompt ή στο context του βοηθού, όχι στη φωνή.

## Guard: `tools/voice-guard.sh`

**Λειτουργία:**
- Βάση: `a510cf3`, που αλλάζει με `VOICE_GUARD_BASE`.
- Τυπώνει PASS, FAIL ή SKIP ανά έλεγχο και βγαίνει με 1 σε οποιοδήποτε FAIL.
- Είσοδος: `git diff --no-renames --name-status BASE --` και `git ls-files --others --exclude-standard`.

**Έλεγχοι:**
1. Το `BASE` είναι πρόγονος του `HEAD` (`merge-base --is-ancestor`).
2. Κανένα diff και κανένα untracked αρχείο στα προστατευμένα paths:
   - `assistant`, `knowledge`, `src/main/resources/db`, `docker`, `kubernetes`, `pom.xml`, `package-lock.json`·
   - `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/hooks/useAssistant.ts`, `frontend/src/api`·
   - `frontend/nginx-k8s.conf`, `nginx-config-fix.yaml`, `.mcp.json`, `.claude`·
   - `ansible`, `azure`, `jenkins`, `scripts`, `.mvn`, `mvnw`, `mvnw.cmd`.
3. Κατάσταση M μόνο για τα αρχεία της λίστας του §9 και κανένα D πουθενά.
4. Νέα αρχεία μόνο κάτω από:
   - `frontend/src/voice/**`·
   - `frontend/src/components/assistant/__tests__/(__snapshots__/)?AssistantPanel.voice(On|Off).test.tsx(.snap)?`·
   - `frontend/src/layouts/SignedInLayout.tsx` και το test του·
   - `frontend/e2e/voice*` και `frontend/e2e/fixtures/voice/**`·
   - `src/main/java/dit/hua/gr/backend/voice/**` και `src/test/java/dit/hua/gr/backend/voice/**`·
   - `tools/**`, `docs/superpowers/plans/2026-12-13-voice-mode.md`, `docs/superpowers/reports/*voice*`.
5. Στο `application.properties` μόνο προσθήκες γραμμών `app.voice.*`, σχολίων ή κενών γραμμών.
6. Secret scan στα αλλαγμένα και στα νέα αρχεία, και στο `dist/` όταν υπάρχει, για `sk_[A-Za-z0-9]{16,}` και `xi-api-key["' ]*[:=]["' ]*[A-Za-z0-9_]{16,}`. Τυπώνει μόνο ονόματα αρχείων.
7. Voice ID:
   - το διαβάζει από το env file με `grep -m1 '^ELEVENLABS_VOICE_ID='`·
   - κάνει `grep -lF` στα αλλαγμένα αρχεία και στο `dist/`·
   - SKIP αν λείπει το env file.

   Δεν τυπώνει ποτέ ID ή κλειδί.

```bash
#!/usr/bin/env bash
set -uo pipefail
BASE=${VOICE_GUARD_BASE:-a510cf3}
ROOT=$(git rev-parse --show-toplevel) || exit 2
cd "$ROOT"; fail=0
pass(){ printf 'PASS  %s\n' "$1"; }; bad(){ printf 'FAIL  %s\n' "$1"; fail=1; }; skip(){ printf 'SKIP  %s\n' "$1"; }
```

## Επαλήθευση

```bash
cd ../Freelance-voice
tools/voice-guard.sh                                   # protected paths, allowed files, secrets, voice id
./mvnw -q -Dtest='Voice*IT,ElevenLabsClientTest,VoiceBudgetTest' test
./mvnw -q test                                         # full suite once before each commit batch
cd frontend
npx vitest run src/voice src/components/assistant
npx vitest run && npm run lint && npm run typecheck
npm run build && ! grep -rqE 'speech-to-text|/api/voice|elevenlabs' dist/       # flag off
sha256sum dist/assets/*.css                                                       # compare with the a510cf3 baseline
VITE_VOICE_ENABLED=true npm run build && ls dist/assets | grep -i voice           # flag on: chunk exists
! grep -rqE 'xi-api-key|sk_[A-Za-z0-9]{16,}' dist/                                 # after both builds
# isolated stack only (P4 onwards), never :3020 or :3010
VITE_VOICE_ENABLED=true API_PROXY_TARGET=http://127.0.0.1:8099 ASSISTANT_PROXY_TARGET=http://127.0.0.1:8092 \
  npx vite --host 127.0.0.1 --port 5174
E2E_BASE_URL=http://127.0.0.1:5174 API_PROXY_TARGET=http://127.0.0.1:8099 npx playwright test e2e/voice.spec.ts
```

## Checklist

- [x] P0a setup χωρίς commit: worktree, branch, πλάνο, guard, baseline tests (13-12)
- [x] P0b baseline test T1 και πρώτα commits (13-12: b613c68, 7e063e7, 286b26a)
- [x] P1 μοντέλα και ρυθμίσεις για τον Stefanos (13-12: v4 Turbo, norm auto, stability 0,5 με stitching· το P1γ έκλεισε)
- [x] P2 backend και ελαφρύ απομονωμένο stack (α: 13-12, 28 tests, suite 1629/1629, commit `4f1ef29`· β: 13-12, +36 tests, suite 1665/1665· γ: 13-12, +49 tests, suite 1714/1714· commits `45c1db4`, `02217f7`, `cc364fe`· δ: 13-12, stack στο :8099, barge-in σε πραγματικό Tomcat, live smoke 17 credits, καθυστέρηση υπολοίπου 51–87 s, teardown)
- [x] P3 design → έγκριση mockup (α: 13-12, έρευνα στο `docs/superpowers/reports/2026-12-13-voice-ui-research.md`· β: 13-12, mockup στο `docs/superpowers/reports/2026-12-13-voice-mockup.html`, εγκρίθηκε η Ζ «Αρθρώνει», η Ε απορρίφθηκε)
- [x] P4 πυρήνας του frontend (α: 13-12, flag, slots, κανόνας ESLint, T1 πράσινο, suite 879/879, CSS ίδιο με τη baseline· β: 14-12, renderer, segmenter, gate, machine, +194 tests, suite 1073/1073, CSS ίδιο με τη baseline· γ: 14-12, ουρά ήχου, speaker, ήχοι, συγχρονισμός ανά πρόταση, συγκατάθεση και «μόνο ακρόαση» σε dry-run, +161 tests, suite 1234/1234, CSS ίδιο με τη baseline· δ: 14-12, πραγματικό TTS μέσω του :8099 από το UI, TTFB p50 211 ms, διακοπή σε 37 ms, ακρόαση του owner, 310 credits, teardown)
- [x] P5 STT και πλήρες απομονωμένο stack → δική σου δοκιμή (14-12: commits `e12892b`, `3d21b2f`, `50d2983`, `5ca38ae`, `a5a561d`, suite 1303/1303· πλήρες stack στο :8099/:5174· desktop WER 17–22%, keyterms 6/6· iPhone OK· Android στο P7· 4 ευρήματα στο P6 και P7· 1.103 credits· teardown 15-12)
- [ ] P6 orb και προσβασιμότητα (15-12: commits `2eb7a4e`, `b5a40f5`· το orb απορρίφθηκε στη δοκιμή του owner· P6β «φωνή μέσα στη συνομιλία»: commits `c2e409b`, `21360a4`, suite 1361/1361, η δοκιμή του owner πέρασε· μέρος 2 «ένας βοηθός πάνω από τις σελίδες»: commits `0458005`, `9173218`, suite 1413/1413, περιμένει τη δοκιμή του owner)
- [ ] P7 σύγκριση baseline και voice → αναφορά
- [ ] P8 merge / build / push (ξεχωριστά GO)
- [ ] P9 README, manual και διαγράμματα UML/C4 στο `redesign` → push με GO

## Prompt για νέα session

**Πρώτη session (P0a).** Άνοιξέ τη στον φάκελο `Freelance`, όπως ως τώρα, και επικόλλησε:

```
Ξεκίνα το P0a του voice mode του ErgoHub. Το εγκεκριμένο πλάνο είναι το
/home/papadooo/.claude/plans/pasted-content-id-71fb-peppy-stardust-of-472208c0-7dfb-42e6-b926-73926bd13bc8.md
Διάβασε πρώτα τις ενότητες «Αποφάσεις», «Κανόνες για κάθε session» και «Κατάσταση», το P0a
στο §15 και το «Guard». Το /tmp/voice-mode-plan.md είναι η παλιά έκδοση: μην το διαβάσεις,
το αντικαθιστάς στο βήμα 1.

GO έχεις μόνο για τα 10 βήματα του P0a. Μην κάνεις commit, μην καλέσεις το ElevenLabs (ούτε
δωρεάν endpoints), μη φτιάξεις το ~/.config/ergohub-voice/env και μην τρέξεις E2E. Μην αγγίξεις
το :3020, το :3010, το working tree του Freelance (εκτός από το git worktree add), τα assistant/
και knowledge/, το ergohub-mcp, MCP ή global ρυθμίσεις.

Πριν ξεκινήσεις, πρόσθεσε στο memory feedback_handoff_prompt_after_each_task.md: όταν κοντεύει
να γεμίσει το context, σταματάς στο πρώτο ασφαλές σημείο, ενημερώνεις το πλάνο και δίνεις prompt
για νέα session πριν από το auto-compact (απόφαση 13-12).

Στο τέλος δώσε αναφορά ανά έλεγχο με τα νούμερα των tests, ενημέρωσε την «Κατάσταση» και δώσε
prompt για το P0b. Μετά σταμάτα.
```

**Επόμενη session: P7 (ενημερώθηκε 15-12, 23:05).** Άνοιξέ τη στον φάκελο `Freelance`, όπως ως τώρα, και επικόλλησε:

```
Συνεχίζουμε το voice mode του ErgoHub με το P7 (σύγκριση baseline και voice).

Πλαίσιο
- Worktree: /home/papadooo/Downloads/GitHub/Freelance-voice, branch feature/voice-mode.
- Πηγή αλήθειας: docs/superpowers/plans/2026-12-13-voice-mode.md. Διάβασε πρώτα την
  «Κατάσταση» (από τη γραμμή 104 ως τις «P2δ: εντολές του stack», μαζί με αυτές) και το
  P7 στο §15, μαζί με το §13 (T1–T8) και το §11 (μυστικά). Μη διαβάσεις όλο το plan.
- Ο κώδικας του P6 έγινε commit: μήνυμα ορίου, επιστροφή από τη μόνο ακρόαση στο μικρόφωνο, φωνή μέσα στη συνομιλία
  (P6β) και ένας βοηθός πάνω από τις σελίδες (μέρος 2). Τελευταίο καταγεγραμμένο υπόλοιπο
  37.775 / 40.000, πριν από τις δοκιμές μου στις 15-12.

Βήμα 0
- git status και git log -8. Περιμένεις καθαρό δέντρο και πάνω πάνω τα commits του P6. Αν
  βρεις κάτι άλλο, σταμάτα και ρώτα με. Αν η «Κατάσταση» γράφει ότι η δοκιμή μου στο
  μέρος 2 του P6 εκκρεμεί, ρώτα με πώς πήγε πριν ξεκινήσεις.
- Σημείωσε τα IDs, την κατάσταση και το uptime των containers του :3020. Δεν τα ξεκινάς.

GO, μέρος 1: ντετερμινιστικά, credits 0
- Guard, όλα τα suites, T1–T8, grep στο bundle με κλειστό και ανοιχτό flag (με κλειστό και
  για earcons και haptics), secret scan και έλεγχος του voice ID, όπως στο P7 του §15.
- Το πλήρες απομονωμένο stack (:8099/:5174) τρέχει από τις 15-12. Αν δεν τρέχει, πες το μου
  και μην το στήσεις πριν απαντήσω. Teardown μόνο όταν το πω.

Μέρος 2: πρόταση για τα live, χωρίς να τα τρέξεις
- Ο κανόνας επιλογής των 18 ερωτήσεων του dev.jsonl του a510cf3, οι εκτελέσεις L0a, L0b,
  L0c, L1, L2, η δοκιμή μου σε Android (adb reverse tcp:5174 tcp:5174) και η μέτρηση WER με
  και χωρίς το keyterm «ErgoHub». Πίνακας κόστους σε credits ανά βήμα, με ταβάνι. Σταμάτα και
  περίμενε δικό μου GO.

Κανόνες
- Ανοιχτές αποφάσεις μου, που δεν αλλάζεις: το ημερήσιο όριο στα STT tokens και στους
  χαρακτήρες TTS· το 429 του ElevenLabs ως VOICE_UNAVAILABLE· η ακρόαση του p2d-smoke.wav·
  το scrollTop του hero· η ροή του κειμένου χωρίς φωνή· η καθυστέρηση του πρώτου request της
  μέρας στον backend (P4δ)· τα keyterms του backend (αλλαγή μόνο με GO μετά τη μέτρηση).
- Μυστικά (§11): το κλειδί και το voice ID μένουν στο env file έξω από το repo. Δεν το
  τυπώνεις, δεν τρέχεις env ή docker inspect χωρίς φίλτρο στο container της φωνής, και τίποτα
  από αυτά δεν μπαίνει σε log, diff, screenshot ή prompt.
- Κανένα push, merge, deploy ή build εικόνας εκτός από το απομονωμένο stack. Καμία κλήση στο
  ElevenLabs χωρίς GO με πίνακα κόστους.
- Μην αγγίξεις τα :3020 (ούτε τον backend του στο :8098), το :3010, το RAG, το MCP
  production, το repo Freelance ή uncommitted δουλειά άλλων sessions.
- Καμία αλλαγή κώδικα στο P7. Ό,τι βρεις γράφεται ως εύρημα στην «Κατάσταση».
- Τρέξε το tools/voice-guard.sh πριν από κάθε commit. Commit μόνο αφού μου δείξεις τη λίστα
  και πάρεις έγκριση. Καμία αναφορά σε AI ή Co-Authored-By.
- Αν δεν χωράνε όλα σε μία session, σταμάτα σε ασφαλές σημείο, ενημέρωσε την «Κατάσταση» και
  δώσε prompt για τη συνέχεια.
- Ένα screenshot ανά οθόνη. Σύντομες απαντήσεις στα ελληνικά. Ώρες πάντα σε ώρα Ελλάδας.
- Στο τέλος ενημέρωσε την «Κατάσταση» και το checklist και δώσε μου πλήρες prompt για την
  επόμενη session, έτοιμο για επικόλληση. Σταματάς εκεί.
```

**Επόμενες sessions.** Το prompt της επόμενης το γράφει κάθε session μόνη της, με τους κανόνες της ενότητας «Κανόνες για κάθε session». Από το P0b και μετά, πηγή είναι το `/home/papadooo/Downloads/GitHub/Freelance-voice/docs/superpowers/plans/2026-12-13-voice-mode.md`.
