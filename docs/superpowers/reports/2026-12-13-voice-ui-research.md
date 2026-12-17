# Voice mode: έρευνα για το UI της φωνής (P3α)

13-12-2026 · branch `feature/voice-mode` · χωρίς κόστος, χωρίς κώδικα, χωρίς mockup.

Η αναφορά τροφοδοτεί το mockup του P3β. Δεν αλλάζει καμία απόφαση του πλάνου (Δ5–Δ8, §7, §8). Όπου προτείνει κάτι νέο, το γράφει ως πρόταση που θέλει έγκριση.

## 1. Τι κοίταξα και με τι επιφυλάξεις

- **Προϊόντα:** ChatGPT Voice, Gemini Live, Claude (mobile voice mode), Microsoft Copilot (Mico), η βιβλιοθήκη ElevenLabs UI, τα voice messages του WhatsApp και του Telegram, και το Siri του iOS 18.
- **Οδηγίες:** web.dev για τα permissions (με το case study του Google Meet), W3C για το SC 1.4.2, οδηγίες για human-in-the-loop έγκριση σε agents (Microsoft Agent Framework, n8n), οδηγίες για fallback σε φωνητικές διεπαφές (Microsoft Copilot Studio, Meta).
- **Βάση μας:** `design/PROMPT-redesign.md`, `design/v2.html`, `design/v2-reference.png`, `design/chat-p1.png`, τα §7 και §8 του πλάνου, και το `AssistantPanel`, το `AuroraOrb` και το `app.css` όπως είναι σήμερα.
- **Επιφυλάξεις:**
  - Για τα περισσότερα προϊόντα πηγή είναι ο τεχνολογικός τύπος και τα teardowns, όχι επίσημα design specs. Ό,τι ήταν σε δοκιμή (π.χ. το push-to-talk του Gemini Live) το γράφω ως διαρροή.
  - Δεν τράβηξα screenshots από τα προϊόντα· η σύγκριση είναι σε επίπεδο συμπεριφοράς.
  - Η βάση του ui-ux-pro-max δεν έχει κανόνες ειδικά για φωνή. Ισχύουν οι γενικοί: στόχος αφής 44 px, μεταβάσεις 150–300 ms, το πολύ 1–2 κινούμενα στοιχεία ανά οθόνη, reduced motion.

## 2. Τι κάνουν τα προϊόντα

| Προϊόν | Πού ζει η φωνή | Ακρόαση και ομιλία | Διακοπή (barge-in) | Τι κρατάμε |
|---|---|---|---|---|
| ChatGPT | Από τον Νοέμβριο 2025 μέσα στο ίδιο το chat, με μεταγραφή στη λίστα μηνυμάτων. Η παλιά χωριστή οθόνη με το orb μένει μόνο ως ρύθμιση «Separate mode» | Δύο κουμπιά στο composer: μικρόφωνο για υπαγόρευση στο πεδίο, waveform για συνομιλία | Μιλάς από πάνω | Η φωνή μένει μέσα στη συνομιλία, και ό,τι ειπώθηκε γίνεται κείμενο που διαβάζεται |
| Gemini Live | Χωριστή οθόνη, με redesign που φέρνει κάτω ένα pill με waveform | Waveform στο pill. Το «pause» έγινε mute του μικροφώνου | Μιλάς ή πατάς την οθόνη. Η Google πρόσθεσε mute ώστε να μη διακόπτεις κατά λάθος, και ετοιμάζει push-to-talk (διαρροή) | Λωρίδα στο κάτω μέρος αντί για σκηνή. Η αυτόματη διακοπή θέλει δικλίδες ακόμη και σε native εφαρμογή |
| Claude (mobile) | Χωριστή οθόνη φωνής | Hands-free ή push-to-talk | Στο hands-free μιλάς από πάνω. Για θορυβώδες περιβάλλον η Anthropic προτείνει push-to-talk | Ο χειροκίνητος έλεγχος προτείνεται ρητά ως η αξιόπιστη λύση στον θόρυβο |
| Copilot (Mico) | Animated χαρακτήρας που αλλάζει σχήμα και χρώμα | Εκφράσεις του χαρακτήρα | — | Τίποτα· είναι το αντίθετο της αισθητικής μας |
| ElevenLabs UI | Components πάνω στο shadcn: Conversation Bar (μικρόφωνο, πεδίο κειμένου, waveform), Voice Button, Orb σε Three.js | Waveform μέσα στο κουμπί, Orb που αντιδρά στον ήχο | Το διαχειρίζεται ο Agent | Η ιδέα της μπάρας «μικρόφωνο + κείμενο μαζί». Όχι τα ίδια τα components: το Conversation Bar θέλει Agent ID του ElevenLabs, ενώ εμείς έχουμε δικό μας βοηθό με Scribe και TTS |
| WhatsApp, Telegram | Μέσα στο composer | Κρατάς το μικρόφωνο και σέρνεις προς τα πάνω για κλείδωμα ή αριστερά για ακύρωση | — | Η ακύρωση πρέπει να βρίσκεται πάντα ένα κλικ μακριά. Οι χειρονομίες «κράτα και σύρε» θέλουν ειδικό χειρισμό για πληκτρολόγιο και screen reader |
| Siri (iOS 18) | Πάνω από όλη την οθόνη | Φωτεινό glow στις άκρες, που αντιδρά στη φωνή | — | Τίποτα· το glow είναι ρητά εκτός |

**Τάση 2025–2026:** η φωνή φεύγει από τη χωριστή οθόνη και μπαίνει στη συνομιλία. Το ChatGPT το έκανε ρητά, και το Gemini Live μικραίνει τον δείκτη σε pill. Αυτό στηρίζει το §7: VoiceBar ως flex sibling, που δεν καλύπτει ποτέ το chat ή μια ConfirmCard.

## 3. Ευρήματα ανά θέμα

### 3.1 Το κουμπί του μικροφώνου

- Το ChatGPT χωρίζει υπαγόρευση (μικρόφωνο) και συνομιλία (waveform) σε δύο κουμπιά. Εμείς έχουμε ένα κουμπί με τρεις ρόλους (§7): ξεκινά την εγγραφή, κλείνει την ομιλία («Τέλος ομιλίας») και κάνει barge-in όσο μιλά ο βοηθός.
- **Κίνδυνος:** ένα κουμπί με τρεις σημασίες μπερδεύει, αν φαίνεται ίδιο και στις τρεις.
- **Για το mockup:** σε κάθε ρόλο αλλάζουν το εικονίδιο και το `aria-label`, και το sticker της VoiceBar λέει την κατάσταση με λέξεις. Το mockup δείχνει και τις τρεις μορφές δίπλα δίπλα.
- **Πάτημα, όχι κράτημα.** Μένει το toggle του §7. Το «κράτα για να μιλήσεις» δεν μπαίνει στο v1: θέλει ισοδύναμο για πληκτρολόγιο και screen reader, και στο forum της OpenAI υπάρχουν παράπονα ότι το «σύρε και κράτα» στο iOS χαλά τη χρήση. Το Claude και το Gemini το δίνουν ως εναλλακτική για θόρυβο, όχι ως προεπιλογή.

### 3.2 Ακρόαση, μεταγραφή, ομιλία

- Τα προϊόντα δείχνουν την κατάσταση σχεδόν μόνο με κίνηση: orb, waveform, glow. Κανένα δεν βάζει μόνιμη ετικέτα κειμένου.
- Το §7 ζητά sticker σε κάθε κατάσταση, και αυτό είναι το σημείο όπου διαφέρουμε σκόπιμα. Η ετικέτα βοηθά στον θόρυβο, σε reduced motion και όταν το χρώμα δεν φτάνει. Είναι και η «κολλημένη ετικέτα» του v2, άρα δένει με την ταυτότητα.
- Ο δίσκος-όργανο του §8 (48 γραμμές σαν βελόνες, όχι waveform ούτε orb) δεν μοιάζει με κανένα από τα παραπάνω. Αυτό είναι καλό: κανείς δεν θα τον μπερδέψει με το orb του ChatGPT ή το Mico.
- Η μεταγραφή ανήκει στη λίστα μηνυμάτων, όπως στο ChatGPT. Το partial μένει μόνο μέσα στη VoiceBar (§8).

### 3.3 Χειροκίνητο barge-in (Δ7)

- Το Claude και το Gemini διακόπτουν όταν μιλάς από πάνω. Η Google όμως πρόσθεσε mute ακριβώς επειδή οι χρήστες διέκοπταν κατά λάθος, και στο Claude ο οδηγός προτείνει push-to-talk όταν υπάρχει θόρυβος.
- Στον browser, με ηχεία laptop, ο ήχος του TTS γυρίζει στο μικρόφωνο, άρα η αυτόματη διακοπή θα έκοβε τον βοηθό με τη δική του φωνή. Το Δ7 μένει όπως είναι.
- **Για το mockup:** δύο ενέργειες πρέπει να ξεχωρίζουν οπτικά.
  - «Διακοπή» (και Esc): σταματά μόνο τον ήχο.
  - Το μικρόφωνο όσο μιλά ο βοηθός: σταματά τον ήχο και ανοίγει ακρόαση.

### 3.4 Επιβεβαίωση ενεργειών μόνο με κουμπί (Δ5)

- Οι οδηγίες για human-in-the-loop συμφωνούν: η ενέργεια σταματά, το UI δείχνει ποιο εργαλείο τρέχει και με ποιες παραμέτρους, και ο χρήστης εγκρίνει ή απορρίπτει. Ο server ξαναελέγχει πριν εκτελέσει. Ένα σκέτο «Έγκριση» με γενική περίληψη θεωρείται αδύναμο.
- Η ConfirmCard μας δείχνει ήδη πεδία και λήξη («Χρήστης: Γιώργος Αντωνίου», «λήγει σε 4:52»), άρα καλύπτει το «δείξε τα στοιχεία».
- Η φωνή φέρνει έναν νέο κίνδυνο: ο χρήστης περιμένει ότι ένα «ναι» αρκεί. Πρόταση για το mockup:
  - όσο εκκρεμεί κάρτα και το voice mode είναι ανοιχτό, κάτω από τα κουμπιά της κάρτας εμφανίζεται μία γραμμή: «Η επιβεβαίωση γίνεται μόνο με το κουμπί»·
  - το κείμενο που λέει το TTS για την κάρτα (`purpose=card`) δεν ζητά ποτέ προφορική απάντηση. Λέει «πάτησε Επιβεβαίωση», όχι «θέλεις να συνεχίσω;».

### 3.5 Σφάλματα και επιστροφή σε κείμενο

- **Άδεια μικροφώνου.** Το web.dev και το Google Meet λένε το ίδιο: ζητάς την άδεια μετά από ενέργεια του χρήστη, εξηγείς πρώτα, και το κουμπί που οδηγεί στο prompt του browser ονομάζει τη συσκευή. Η inline συγκατάθεση του §7 με το «Ενεργοποίηση μικροφώνου» ακολουθεί ακριβώς αυτό.
  - Μετά από μόνιμη άρνηση ο browser δεν ξαναρωτά. Το UI εξηγεί πώς ανοίγει η άδεια από τις ρυθμίσεις του browser και προτείνει «Μόνο ακρόαση».
- **Ποτέ αδιέξοδο.** Η Meta και η Microsoft προτείνουν αλλαγή τρόπου εισόδου (φωνή → κείμενο) αντί για σκέτο «δεν κατάλαβα». Αυτό κάνει ήδη το Δ6: η αμφίβολη μεταγραφή πηγαίνει στο πεδίο κειμένου.
- **Οι 7 κωδικοί του §10** (`VOICE_NOT_ALLOWED`, `VOICE_UNAVAILABLE`, `VOICE_BAD_REQUEST`, `VOICE_RATE_LIMITED`, `VOICE_BUDGET`, `VOICE_QUOTA`, `VOICE_TIMEOUT`): κάθε μήνυμα λέει τι έγινε και τι μπορεί να κάνει ο χρήστης, όπως ζητά το `PROMPT-redesign.md`. Ό,τι είχε ειπωθεί ως εκείνη τη στιγμή μένει στο πεδίο κειμένου και δεν χάνεται.
- **Πρόταση (θέλει GO):** η Microsoft συστήνει το πολύ δύο fallbacks πριν στείλεις τον χρήστη αλλού. Μετά από δύο συνεχόμενες αποτυχίες STT, η VoiceBar θα πρότεινε «Μόνο κείμενο». Δεν υπάρχει στο πλάνο.

### 3.6 Προσβασιμότητα

- **WCAG 1.4.2 (Audio Control, επίπεδο A).** Ήχος που ξεκινά μόνος του και κρατά πάνω από 3 s θέλει ορατό κουμπί για παύση ή διακοπή, ανεξάρτητο από την ένταση του συστήματος. Η απάντηση του βοηθού ξεκινά να ακούγεται χωρίς νέο πάτημα, άρα το «Διακοπή» και το ηχείο on/off πρέπει να φαίνονται όσο μιλά.
  - Για το mockup: το ηχείο είναι το πρώτο στοιχείο της VoiceBar στη σειρά του Tab, όπως προτείνει η τεχνική G170 («κοντά στην αρχή»).
- **Screen reader και TTS μαζί.** Αν ο χρήστης έχει screen reader και ανοιχτό ηχείο, ακούει δύο φωνές. Το §8 ήδη:
  - δεν ανακοινώνει τα partials·
  - λέει το «Μιλάω» μόνο μία φορά·
  - κρατά τον καμβά `aria-hidden`.

  Ο screen reader δεν ανιχνεύεται αξιόπιστα, γι' αυτό η λύση είναι το καθαρό «Μόνο κείμενο» και το ηχείο που κλείνει με ένα πάτημα. Στο P6 ελέγχεται και πώς ανακοινώνεται η απάντηση που έρχεται σε stream: μία φορά στο τέλος, όχι κομμάτι κομμάτι.
- **Reduced motion, στόχοι αφής, status.** Το §8 καλύπτει το reduced motion (ακίνητος δίσκος, 4 βήματα έντασης) και το `role=status`. Τα 44 px του μικροφώνου ξεπερνούν το ελάχιστο των 24 px του WCAG 2.2 (2.5.8).

## 4. Τι δεν ταιριάζει σε εμάς

| Μοτίβο | Πού το είδα | Γιατί όχι |
|---|---|---|
| Full-screen orb ή χωριστή οθόνη φωνής | ChatGPT (παλιό, τώρα ρύθμιση), Gemini Live, Claude | Κρύβει το chat και τις ConfirmCards. Το §7 το απαγορεύει |
| Animated χαρακτήρας | Copilot Mico | Διακοσμητική κίνηση με «συναίσθημα». Ξένο προς το v2 και προς το product register |
| Glow στις άκρες ή γύρω από το orb | Siri | Ρητά εκτός (§7, `PROMPT-redesign.md`) |
| Orb σε Three.js / WebGL | ElevenLabs UI | Βαρύ για ένα panel 400 px και μόνο διακοσμητικό. Ο δίσκος σε Canvas 2D κάνει τη δουλειά |
| Αυτόματο barge-in με τη φωνή | Claude, Gemini | Echo από ηχεία στον browser. Δ7 |
| Συνεχής συνομιλία | Claude hands-free, Gemini | Δ8 |
| Επιβεβαίωση με «ναι» | — | Δ5 |
| «Κράτα και σύρε» | WhatsApp, Telegram | Χωρίς απλό ισοδύναμο για πληκτρολόγιο και screen reader στο v1 |
| Earcons (ήχοι κατάστασης) | — | Ανταγωνίζονται το TTS και τον screen reader. Δεν μπαίνουν στο v1 |

**Εύρημα στον κώδικά μας.** Το `AuroraOrb` του header έχει conic gradient από λάιμ και πορτοκαλί, θολό φωτοστέφανο (`filter: blur(10px)`, opacity 0,4) και περιστρέφεται συνεχώς (9 s). Σε voice mode θα ήταν δεύτερο κινούμενο στοιχείο δίπλα στον δίσκο, με glow που το §7 αποκλείει για τη φωνή.
- **Πρόταση (θέλει GO):** όσο είναι ανοιχτό το voice mode, το orb μένει ακίνητο (`data-motion=static`, όπως ήδη στο reduced motion). Έξω από το voice mode δεν αλλάζει τίποτα, άρα το baseline και το T1 μένουν ίδια.
- Το §7 λέει «header αμετάβλητο», γι' αυτό αποφασίζεις εσύ.

## 5. Τι πρέπει να δείχνει το mockup του P3β

1. **Desktop**, panel 400 px: λίστα με μια ConfirmCard σε εκκρεμότητα, VoiceBar 88 px, composer με μικρόφωνο 44 px αριστερά του send.
   - **Θέση του δίσκου:** κύρια πρόταση ο δίσκος αριστερά στη VoiceBar, γιατί ακολουθεί την τάση του §2 και δεν παίρνει ύψος από τη λίστα στα 620 px του panel.
   - Ένα μικρό καρέ με την κεντρική σκηνή, μόνο για σύγκριση, ώστε να διαλέξεις με εικόνα (§7).
2. **Mobile** 390 px: VoiceBar 72 px με δίσκο 48 px, και η compact μορφή 56 px με δίσκο 36 px όταν ανοίγει το πληκτρολόγιο.
3. **Λωρίδα με τις 10 καταστάσεις** του §8, η καθεμία με δίσκο, sticker και το κείμενο της ανακοίνωσης.
4. **Οι τρεις ρόλοι του μικροφώνου** (§3.1), και η διαφορά «Διακοπή» / «μικρόφωνο όσο μιλά» (§3.3).
5. **Συγκατάθεση inline** με τα τρία κουμπιά του §7.
6. **Σφάλματα:** άρνηση μικροφώνου με οδηγία για τον browser· `VOICE_BUDGET` ή `VOICE_QUOTA`· `VOICE_TIMEOUT` με τη μεταγραφή να μένει στο πεδίο κειμένου.
7. **Κάρτα σε voice mode**, με τη γραμμή «Η επιβεβαίωση γίνεται μόνο με το κουμπί» (§3.4).
8. **Reduced motion:** ένα καρέ με ακίνητο δίσκο και τα 4 βήματα έντασης.
9. **Περιεχόμενο:** ρεαλιστικά ελληνικά από πραγματικές ροές (admin που εγκρίνει χρήστη, freelancer που ζητά ανοιχτά projects), με τη σημείωση «ενδεικτικά, μόνο για το mockup», όπως στο `chat-p1.png`.

**Χρώμα σφάλματος.** Στο v2 και στο `chat-p1.png` το πορτοκαλί `#FF6B35` είναι το χρώμα του κύριου κουμπιού και του send. Αν σημαίνει και «σφάλμα» μέσα στο ίδιο panel, η σημασία του θολώνει. Προτείνω να μείνει η κρέμ διαγράμμιση με κείμενο του §7, χωρίς πορτοκαλί. Η απόφαση είναι δική σου στο P3β.

## 6. Αποφάσεις για τον owner

Νέες από αυτή την έρευνα:
1. Ακίνητο `AuroraOrb` όσο είναι ανοιχτό το voice mode (§4).
2. Πορτοκαλί ή όχι στο σφάλμα (§5).
3. Θέση του δίσκου: κρίνεται στο mockup (§5.1).
4. Πρόταση «Μόνο κείμενο» μετά από δύο συνεχόμενες αποτυχίες STT (§3.5).

Μένουν ανοιχτές όπως ήταν, χωρίς αλλαγή: το ημερήσιο όριο στα STT tokens, το 429 του ElevenLabs ως `VOICE_UNAVAILABLE` και η ακρόαση του `p2d-smoke.wav`.

## Πηγές

- [Engadget: Now you can use ChatGPT Voice without leaving your chat](https://www.engadget.com/ai/now-you-can-use-chatgpt-voice-without-leaving-your-chat-195000538.html)
- [TechCrunch: ChatGPT's voice mode is no longer a separate interface](https://techcrunch.com/2025/11/25/chatgpts-voice-mode-is-no-longer-a-separate-interface/)
- [MacRumors: ChatGPT Voice Mode now works inside your existing conversation](https://www.macrumors.com/2025/11/26/chatgpt-voice-mode-update-seamless-chat/)
- [OpenAI Help: Voice mode FAQ](https://help.openai.com/en/articles/8400625-voice-mode-faq)
- [OpenAI Academy: Using voice](https://academy.openai.com/public/clubs/work-users-ynjqu/resources/using-voice)
- [OpenAI Community: Drag and hold to record breaks usability on iOS](https://community.openai.com/t/drag-and-hold-to-record-breaks-usability-on-ios/1273423)
- [9to5Google: Gemini Live mute](https://9to5google.com/2025/12/12/gemini-live-mute/)
- [Android Authority: Gemini Live redesign (teardown)](https://androidauthority.com/gemini-live-redesign-apk-teardown-3721755)
- [Android Authority: Gemini Live push-to-talk (διαρροή)](https://www.androidauthority.com/gemini-live-push-to-talk-3684532/)
- [Google Help: Talk naturally with Gemini Live](https://support.google.com/gemini/answer/15274899)
- [Claude Help Center: Use voice mode](https://support.claude.com/en/articles/11101966-use-voice-mode)
- [Claude: How to choose between voice mode and dictation](https://claude.com/resources/tutorials/how-to-choose-between-voice-mode-and-dictation)
- [TechCrunch: Microsoft's Mico is a Clippy for the AI era](https://techcrunch.com/2025/10/23/microsofts-mico-is-a-clippy-for-the-ai-era)
- [ElevenLabs UI: components](https://ui.elevenlabs.io/docs/components) και [Conversation Bar](https://ui.elevenlabs.io/docs/components/conversation-bar)
- [ElevenLabs blog: Introducing ElevenLabs UI](https://elevenlabs.io/blog/elevenlabs-ui)
- [Meta Newsroom: New voice message features on WhatsApp](https://about.fb.com/news/2022/03/new-voice-message-features-on-whatsapp/)
- [MacRumors: WhatsApp locked audio recording](https://www.macrumors.com/2017/11/28/whatsapp-locked-audio-recording-update/)
- [9to5Mac: New Apple Intelligence Siri looks different](https://9to5mac.com/2024/11/03/new-apple-intelligence-siri-looks-different-works-the-same/)
- [web.dev: Web permissions best practices](https://web.dev/articles/permissions-best-practices)
- [web.dev: How Google Meet improved audio and video permissions](https://web.dev/case-studies/google-meet-permissions-best-practices)
- [Chrome for Developers: Rethink web permissions](https://developer.chrome.com/blog/rethinking-web-permissions)
- [W3C: Understanding SC 1.4.2 Audio Control](https://www.w3.org/WAI/WCAG21/Understanding/audio-control.html)
- [W3C: Understanding SC 2.5.8 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- [W3C: Understanding SC 4.1.3 Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
- [Smashing Magazine: Making Immersive LLM Chat Experiences More Accessible](https://smashingmagazine.com/2026/11/making-immersive-llm-chat-experiences-more-accessible/)
- [DEV: Screen reader experience analysis on Claude.ai](https://dev.to/wiscer/screen-reader-experience-analysis-on-claudeai-433a)
- [Microsoft Learn: Human-in-the-loop (Agent Framework, AG-UI)](https://learn.microsoft.com/en-us/agent-framework/integrations/ag-ui/human-in-the-loop)
- [n8n Docs: Human in the loop for tools](https://docs.n8n.io/build/integrate-ai/ai-examples/human-in-the-loop-for-tools)
- [DEV: Show the agent's evidence before asking for one-click approval](https://dev.to/haaaaaley/show-the-agents-evidence-before-asking-for-one-click-approval-1g7d)
- [Microsoft Learn: Design graceful fallbacks and handoffs](https://learn.microsoft.com/en-gb/microsoft-Copilot-studio/guidance/cux-fallbacks)
- [Meta for Developers: Voice design](https://developers.meta.com/horizon/design/voice/)
