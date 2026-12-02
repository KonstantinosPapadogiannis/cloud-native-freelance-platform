# Φάση C: οθόνες διαχείρισης, πλάνο υλοποίησης

> **Για όποιον εκτελεί το πλάνο:** χρησιμοποίησε το superpowers:executing-plans, inline, χωρίς subagents. Τα βήματα έχουν checkbox (`- [ ]`). Δεν υλοποιείται τίποτα πριν από την έγκριση του owner.

**Στόχος:** Ο admin κάνει από το UI ό,τι του επιτρέπει σήμερα μόνο το API: δημιουργεί και επεξεργάζεται χρήστες, επεξεργάζεται, διαγράφει και ολοκληρώνει projects. Κάθε διαγραφή ή ολοκλήρωση ζητά επιβεβαίωση, και κάθε άρνηση του backend φτάνει στην οθόνη ως συγκεκριμένο ελληνικό μήνυμα.

**Αρχιτεκτονική:** Τα endpoints υπάρχουν ήδη (`POST/PUT/DELETE /api/user`, `PUT/DELETE /api/project/{id}`, `PUT /api/project/{id}/complete`). Το backend αλλάζει μόνο σε δύο κανόνες: ο admin δεν κλειδώνει έξω τον εαυτό του, και ένα project με ιστορικό δεν διαγράφεται. Στο frontend προστίθενται ένα κοινό `ConfirmDialog` πάνω στο `AlertDialog` του `radix-ui`, μια φόρμα χρήστη, και η φόρμα project του πελάτη, που μεταφέρεται σε κοινό component.

**Stack:** Spring Boot, JUnit με το `ApiTestBase`, React με Vitest και Testing Library, `radix-ui`, Playwright με `@axe-core/playwright`.

**Πηγή:** [2026-11-28-audit-closure.md](2026-11-28-audit-closure.md), Φάση C και ο πίνακας «Αποφάσεις που θα χρειαστούν από τον owner».

## Αποφάσεις

Οι γραμμές με **(owner)** είναι προτάσεις που θέλουν το «ναι» σου μαζί με την έγκριση του πλάνου.

| Θέμα | Απόφαση |
|---|---|
| Διαγραφή project από admin **(owner)** | Επιτρέπεται σε `PENDING`, `APPROVED`, `DENIED`, `EXPIRED`. Σε `IN_PROGRESS` και `COMPLETED` απορρίπτεται, όπως και σήμερα όταν το project έχει μηνύματα ή αναφορές. Ο λόγος: το `Project.reviews` έχει `CascadeType.REMOVE`, άρα η διαγραφή ενός ολοκληρωμένου project σβήνει σιωπηλά και τις κριτικές του freelancer. Ο κανόνας είναι ο ίδιος με τη διαγραφή χρήστη (`USER_IN_USE`): η συνεργασία που έγινε μένει ως ιστορικό. |
| Νέος κωδικός `PROJECT_IN_USE` | Τον παίρνει κάθε άρνηση διαγραφής λόγω ιστορικού (κατάσταση `IN_PROGRESS`/`COMPLETED`, μηνύματα, αναφορές), για όλους τους ρόλους. Σήμερα αυτές οι αρνήσεις απαντούν `PROJECT_WRONG_STATE`, που στα ελληνικά λέει «δεν βρίσκεται σε κατάσταση…», ενώ το εμπόδιο είναι το ιστορικό. Ο επιπλέον κανόνας κατάστασης του πελάτη μένει `PROJECT_WRONG_STATE`. Το `ergohub-mcp` δεν καλεί διαγραφή project (έλεγχος 2-12). |
| Επεξεργασία project από admin **(owner)** | Σε `PENDING`, `APPROVED`, `DENIED`, `IN_PROGRESS`, χωρίς αλλαγή κατάστασης (όπως σήμερα). Σε `COMPLETED` και `EXPIRED` απορρίπτεται με `PROJECT_WRONG_STATE`. Εκεί το `@FutureOrPresent` της προθεσμίας θα απέρριπτε ούτως ή άλλως σχεδόν κάθε αποθήκευση, και η αλλαγή αμοιβής μετά το τέλος θα ξανάγραφε ιστορικό. |
| Ολοκλήρωση | Μόνο από `IN_PROGRESS` (το `ProjectStateMachine` το επιβάλλει ήδη). Η ειδοποίηση πηγαίνει μόνο στον πελάτη, όπως όρισε η Φάση A (`completionByAnAdminNotifiesOnlyTheClient`). Δεν αλλάζει. |
| Ο admin και ο δικός του λογαριασμός **(owner)** | Το API αρνείται με `409 SELF_LOCKOUT` αλλαγή του δικού του ρόλου και διαγραφή του δικού του λογαριασμού. Έτσι μένει πάντα τουλάχιστον ένας admin, ακόμη κι αν η κλήση έρθει από script ή από τον βοηθό. Στο UI η δική του γραμμή δεν έχει «Επεξεργασία» ούτε «Διαγραφή», μόνο την ετικέτα «Εσύ». Ο δικός του λογαριασμός αλλάζει από τις σελίδες λογαριασμού. Η διαγραφή άλλων admin μένει κρυμμένη στο UI, όπως σήμερα. |
| Νέος χρήστης | Το backend δημιουργεί λογαριασμό σε αναμονή και δεν αλλάζει. Η φόρμα έχει checkbox «Έγκριση τώρα», επιλεγμένο από την αρχή. Μετά τη δημιουργία καλεί το υπάρχον `setUserVerified(username, true, defaultVerifyReason)`, δηλαδή την ίδια ροή με το κουμπί «Έγκριση» (ειδοποίηση και email). Ένας λογαριασμός σε αναμονή δεν μπαίνει στην εφαρμογή, ακόμη κι αν είναι admin (`PrivateRoute`). |
| Επιβεβαίωση | Νέο `ConfirmDialog` πάνω στο `AlertDialog` του `radix-ui` (ήδη εξάρτηση· το `sheet.tsx` χρησιμοποιεί το `Dialog` του ίδιου πακέτου). Αντικαθιστά το `window.confirm` στις σελίδες admin. Τα άλλα τέσσερα `window.confirm` (πελάτης, passkeys, προφίλ, ασφάλεια λογαριασμού) μένουν εκτός φάσης. Αναφορές: οι διάλογοι διαγραφής του GitHub (repository) και του Stripe Dashboard (customer). Και οι δύο ονομάζουν το αντικείμενο στον τίτλο, λένε σε μία πρόταση τι χάνεται, και το κουμπί γράφει το ρήμα με το αντικείμενο («Διαγραφή χρήστη»), όχι «OK». |
| Συμπεριφορά διαλόγου | Η εστίαση ανοίγει στο «Άκυρο». Το Esc ακυρώνει και η εστίαση γυρίζει στο κουμπί που τον άνοιξε. Όσο τρέχει η κλήση, το κουμπί επιβεβαίωσης κλειδώνει (`aria-busy`). Σε άρνηση ο διάλογος μένει ανοιχτός, με το ελληνικό μήνυμα σε `role="alert"`. Σε επιτυχία κλείνει και το `Feedback` της σελίδας λέει τι έγινε. |
| Φόρμες | Το `ProjectForm` μεταφέρεται από το `pages/client/Projects.tsx` στο `components/app/ProjectForm.tsx` με prop `withImage`. Ο admin δεν αλλάζει εικόνα, αφού το `POST /{id}/image` είναι μόνο για `CLIENT`. Η νέα `UserForm` ακολουθεί το ίδιο σχήμα. Και οι δύο ανοίγουν πάνω από τη λίστα, όπως σήμερα στον πελάτη, και με το `useFormFocus` η εστίαση γυρίζει στο κουμπί που τις άνοιξε. |
| Τίτλος στα 320px | Το `h3` του `ProjectRow` παίρνει `min-w-0 [overflow-wrap:anywhere] hyphens-auto`. Το `break-words` δεν αρκεί: δεν μικραίνει το min-content, άρα το flex item δεν στενεύει κάτω από τη μεγαλύτερη λέξη. Το `hyphens-auto` με `lang="el"` βάζει παύλα όπου ο browser έχει λεξικό. Το ίδιο μοτίβο υπάρχει στα `Passkeys.tsx` και `ForgotPassword.tsx`. Ο `ProjectRow` χρησιμοποιείται και στις σελίδες πελάτη και freelancer, οπότε διορθώνονται κι εκείνες. |

## Global Constraints

- Branch `redesign`, ένα commit ανά λογική αλλαγή, Conventional Commits στα αγγλικά, χωρίς AI attribution, χωρίς push.
- UI στα ελληνικά. Κώδικας, σχόλια και commits στα αγγλικά. Κανένα κατασκευασμένο δεδομένο στο UI.
- Κάθε νέα ενέργεια μόνο για `ADMIN`: `401` χωρίς σύνδεση, `403` για κάθε άλλο ρόλο.
- Κάθε άρνηση του backend φτάνει στην οθόνη μέσω `thrownMessage` και `el.errors.byCode`, ποτέ ως αγγλικό κείμενο του server.
- Πριν από το styling της φόρμας και του διαλόγου φορτώνεις `frontend-design` και `impeccable`. Πυκνότητα και τυπογραφία όπως στο `Users.tsx`, light και dark, contrast AA, πλήρες πληκτρολόγιο.
- Tests: η κλάση ή το αρχείο που αγγίζεις. Πλήρης σουίτα μία φορά, στο Task 7.
- Το :3010 δεν αγγίζεται. Rebuild του :3020 μόνο με έγκριση του owner. Τα E2E που τρέχουν στο dev server (:5174) θέλουν `API_PROXY_TARGET=http://localhost:8098`.
- Η Φάση 0 (rotation των secrets) είναι του owner και δεν αγγίζεται.

## Review Focus

1. Ο admin αλλάζει τον δικό του ρόλο σε `CLIENT` ή διαγράφει τον εαυτό του μέσω API ή βοηθού: η πλατφόρμα δεν πρέπει να μείνει χωρίς admin (Task 1, `adminCannotLockThemselvesOut`).
2. Το backend αρνείται ενώ ο διάλογος είναι ανοιχτός (π.χ. `USER_IN_USE`): το μήνυμα φαίνεται μέσα στον διάλογο, τα κουμπιά ξεκλειδώνουν, η λίστα δεν αλλάζει (Task 3, `refusalStaysInTheDialog`· Task 4, `deleteAsksFirstAndShowsRefusal`).
3. Διπλό κλικ στο κουμπί επιβεβαίωσης: γίνεται μία μόνο κλήση (Task 3, `confirmRunsOnce`).
4. Ο admin ανοίγει για επεξεργασία ένα `IN_PROGRESS` project με προθεσμία που έχει περάσει: πρέπει να δει μήνυμα στο πεδίο της προθεσμίας πριν από την αποστολή, όχι γενικό σφάλμα 400 (Task 5, `pastDeadlineIsCaughtBeforeSaving`).
5. Η δημιουργία χρήστη πετυχαίνει αλλά η έγκριση αποτυγχάνει: ο admin δεν πρέπει να ξαναπατήσει «Αποθήκευση» και να πάρει `USERNAME_TAKEN` για τον λογαριασμό που μόλις έφτιαξε (Task 4, `createdButNotApproved`).

---

### Task 1: ο admin δεν κλειδώνει έξω τον εαυτό του

**Files:**
- Modify: `src/main/java/dit/hua/gr/backend/exception/ErrorCode.java` (`SELF_LOCKOUT`)
- Modify: `src/main/java/dit/hua/gr/backend/service/UserService.java` (`updateUser`, `deleteUserChecked`)
- Modify: `src/main/java/dit/hua/gr/backend/controller/UserController.java`
- Modify: `frontend/src/i18n/el.ts` (`errors.byCode.SELF_LOCKOUT`)
- Test: `src/test/java/dit/hua/gr/backend/api/AdminUserIT.java`, `src/test/java/dit/hua/gr/backend/api/PermissionMatrixIT.java`

**Interfaces:**
- Produces: `UserService.updateUser(Integer id, AdminUserRequest request, String actorUsername)`, `UserService.deleteUserChecked(Integer id, String actorUsername)`. Ο controller περνά `authentication.getName()`. Η σύγκριση με το username είναι ασφαλής, γιατί κάθε αλλαγή username ακυρώνει τα παλιά tokens (`tokenVersion`).
- Produces: `409` με `code` `SELF_LOCKOUT`.

- [x] **Step 1: Έλεγχος καλούντων.** `rg -n "updateUser\(|deleteUserChecked\(" src ../ergohub-mcp/src`. Κάθε καλών ενημερώνεται στο ίδιο commit.
- [x] **Step 2: Failing tests στο `AdminUserIT`.**
  - `adminCannotLockThemselvesOut` (`@ParameterizedTest`): ο admin στέλνει `PUT /api/user/{ownId}` με `role` `CLIENT` και `DELETE /api/user/{ownId}`. Και τα δύο → `409`, `code` `SELF_LOCKOUT`. Στη βάση ο ρόλος είναι ακόμη `ADMIN` και ο λογαριασμός υπάρχει.
  - `adminCanStillEditTheirOwnEmail`: ίδιος ρόλος, νέο email → `200`.
  - `adminCanDemoteAnotherAdmin`: δεύτερος admin → `CLIENT` → `200`.
  - Στο `PermissionMatrixIT`, για `POST /api/user`, `PUT /api/user/{id}` και `DELETE /api/user/{id}` με στόχο τον `otherClient`: anon → 401, client → 403, freelancer → 403. Προσθέτεις όσες γραμμές λείπουν.
- [x] **Step 3: Τρέξε και δες να αποτυγχάνουν.** `./mvnw -q verify -Dit.test='AdminUserIT,PermissionMatrixIT' -Dtest=none -Dsurefire.failIfNoSpecifiedTests=false`. Αναμενόμενο: FAIL στα δύο σενάρια του `adminCannotLockThemselvesOut`.
- [x] **Step 4: Υλοποίηση.** Στο `updateUser`: αν `user.getUsername().equals(actorUsername)` και `request.role() != user.getRole()`, ρίχνεις `ApiException(CONFLICT, SELF_LOCKOUT, …)` πριν από κάθε άλλη αλλαγή. Στο `deleteUserChecked`, ο ίδιος έλεγχος πριν από το `hasWork`. Κείμενο στο `el.ts`: «Δεν μπορείς να αλλάξεις τον ρόλο σου ή να διαγράψεις τον δικό σου λογαριασμό.»
- [x] **Step 5: Τρέξε ξανά τα δύο IT.** Αναμενόμενο: PASS.
- [x] **Step 6: Commit.** `feat(admin): stop admins from demoting or deleting themselves`.

### Task 2: ένα project με ιστορικό δεν διαγράφεται

**Files:**
- Modify: `ErrorCode.java` (`PROJECT_IN_USE`), `service/ProjectService.java` (`update`, `delete`)
- Modify: `frontend/src/i18n/el.ts` (`errors.byCode.PROJECT_IN_USE`)
- Test: `src/test/java/dit/hua/gr/backend/api/ProjectApiIT.java`

**Interfaces:**
- Produces: `409 PROJECT_IN_USE` για κάθε διαγραφή που απορρίπτεται λόγω ιστορικού. `409 PROJECT_WRONG_STATE` για επεξεργασία από admin σε `COMPLETED` ή `EXPIRED`.

- [x] **Step 1: Έλεγχος καλούντων.** `rg -ln "PROJECT_WRONG_STATE" --glob '!**/node_modules/**' --glob '!target/**'` στο `Freelance` και στο `../ergohub-mcp`. Όποιο έγγραφο ή test περιγράφει την άρνηση διαγραφής ενημερώνεται στο ίδιο commit.
- [x] **Step 2: Failing tests στο `ProjectApiIT`.**
  - `adminDeleteFollowsTheHistoryRule` (`@ParameterizedTest`): `PENDING`, `APPROVED`, `DENIED`, `EXPIRED` → `204`. `IN_PROGRESS` → `409 PROJECT_IN_USE`. `COMPLETED` με μία κριτική → `409 PROJECT_IN_USE`, και το project και η κριτική υπάρχουν ακόμη.
  - `adminEditFollowsTheStatusRule` (`@ParameterizedTest`): `PENDING`, `APPROVED`, `DENIED`, `IN_PROGRESS` → `200` με την ίδια κατάσταση και τον νέο τίτλο. `COMPLETED`, `EXPIRED` → `409 PROJECT_WRONG_STATE`.
  - Στα υπάρχοντα `deletingAProjectThatHasAReportIsRefused` και `clientCannotDeleteInProgressOrCompletedProjectReturns409`, ο αναμενόμενος κωδικός γίνεται `PROJECT_IN_USE`.
- [x] **Step 3: Τρέξε το `ProjectApiIT`.** Αναμενόμενο: FAIL στα παραπάνω.
- [x] **Step 4: Υλοποίηση στο `ProjectService.delete`.** Η σειρά είναι: `requireOwner` για μη admin (το `403` προηγείται, ώστε να μη μαθαίνει ένας ξένος πελάτης αν το project έχει ιστορικό) → έλεγχος ιστορικού για όλους (`IN_PROGRESS`, `COMPLETED`, μηνύματα, αναφορές → `PROJECT_IN_USE`) → ο υπάρχων κανόνας κατάστασης μόνο για τον πελάτη (`PROJECT_WRONG_STATE`). Στο `update`: όταν ο actor είναι admin και η κατάσταση είναι `COMPLETED` ή `EXPIRED`, ρίχνεις `PROJECT_WRONG_STATE`. Κείμενο στο `el.ts`: «Το project έχει ιστορικό (συνεργασία σε εξέλιξη ή ολοκληρωμένη, μηνύματα ή αναφορές), γι’ αυτό δεν διαγράφεται.»
- [x] **Step 5: Τρέξε `ProjectApiIT`, `PermissionMatrixIT`, `ChatApiIT`.** Αναμενόμενο: PASS.
- [x] **Step 6: Commit.** `feat(projects): keep projects with history from being deleted`. Στο σώμα: το cascade των κριτικών και γιατί υπάρχει νέος κωδικός.

### Task 3: `ConfirmDialog`

**Files:**
- Create: `frontend/src/components/app/ConfirmDialog.tsx`
- Create: `frontend/src/components/app/__tests__/ConfirmDialog.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  type ConfirmDialogProps = {
    trigger: React.ReactElement; // the button that opens it, rendered through AlertDialog.Trigger asChild
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>; // reject → its Greek message stays in the dialog
  };
  ```
  Το κουμπί επιβεβαίωσης είναι `variant="destructive"`. Το «Άκυρο» παίρνει το `el.app.cancel`.

- [x] **Step 1: Failing tests.**
  - `opensWithFocusOnCancel`: κλικ στο trigger → `getByRole('alertdialog', { name: title })` και το «Άκυρο» έχει την εστίαση.
  - `escapeClosesAndReturnsFocus`: Esc → ο διάλογος κλείνει, το trigger έχει την εστίαση, το `onConfirm` δεν κλήθηκε.
  - `confirmRunsOnce`: το `onConfirm` επιστρέφει promise που δεν λύνεται. Δύο κλικ στο κουμπί επιβεβαίωσης → μία κλήση, και το κουμπί είναι `disabled` με `aria-busy="true"`.
  - `refusalStaysInTheDialog`: το `onConfirm` απορρίπτεται με `new Error('Ο χρήστης έχει projects…')` → ο διάλογος μένει ανοιχτός, το `role="alert"` περιέχει το κείμενο και τα δύο κουμπιά είναι ενεργά.
  - `successCloses`: το `onConfirm` λύνεται → ο διάλογος κλείνει.
- [x] **Step 2: `npx vitest run src/components/app/__tests__/ConfirmDialog.test.tsx`.** Αναμενόμενο: FAIL, το component δεν υπάρχει.
- [x] **Step 3: Υλοποίηση.** `AlertDialog` από το `radix-ui`. Το overlay και η κάρτα ακολουθούν το `sheet.tsx` στα χρώματα, και η κάρτα έχει `rounded-[22px]` όπως οι γραμμές των λιστών. Το `onConfirm` καλείται με `preventDefault` στο `AlertDialog.Action`, για να μην κλείσει ο διάλογος πριν από την απάντηση. Το μήνυμα σφάλματος βγαίνει από `thrownMessage`.
- [x] **Step 4: Τρέξε το test.** Αναμενόμενο: PASS.
- [x] **Step 5: Commit.** `feat(ui): add an accessible confirm dialog`.

### Task 4: χρήστες: δημιουργία, επεξεργασία, διαγραφή με επιβεβαίωση

**Files:**
- Create: `frontend/src/pages/admin/UserForm.tsx`
- Create: `frontend/src/pages/admin/__tests__/Users.test.tsx`
- Modify: `frontend/src/pages/admin/Users.tsx`, `frontend/src/api/app.ts`, `frontend/src/api/appTypes.ts`, `frontend/src/i18n/el.ts`
- Modify: `frontend/src/pages/admin/__tests__/Admin.test.tsx` (όπου κάνει mock το `window.confirm` για τη διαγραφή)
- Modify: `frontend/e2e/a11y.spec.ts`

**Interfaces:**
- Consumes: `ConfirmDialog` (Task 3), `SELF_LOCKOUT` (Task 1), `getSession()` από το `lib/session.ts` για τη δική σου γραμμή.
- Produces: `type AdminUserInput = { username: string; email: string; password: string | null; role: Role }`, `createUser(input: AdminUserInput): Promise<void>`, `updateUser(id: number, input: AdminUserInput): Promise<void>`. Το `password` είναι `null` όταν το πεδίο μένει κενό στην επεξεργασία.
- Produces: `UserForm({ user, onSaved, onCancel }: { user: AdminUser | null; onSaved: (message: string) => void; onCancel: () => void })`. Τα ids είναι `us-new` και `us-edit-${id}`, για το `useFormFocus`.

**Κείμενα** (στο `el.app.admin`, εκτός αν λέει αλλιώς):

| Κλειδί | Κείμενο |
|---|---|
| `newUser` | Νέος χρήστης |
| `editUserTitle(name)` | `Επεξεργασία: ${name}` |
| `editUserFor(name)` / `deleteUserFor(name)` | `Επεξεργασία χρήστη: ${name}` / `Διαγραφή χρήστη: ${name}` |
| `fields` | Όνομα χρήστη · Email · Κωδικός · Νέος κωδικός · Ρόλος |
| `passwordKeepHint` | Άφησέ το κενό για να μείνει ο τωρινός. |
| `sessionsHint` | Αν αλλάξεις όνομα χρήστη, ρόλο ή κωδικό, ο χρήστης αποσυνδέεται από όλες τις συσκευές. |
| `approveNow` / `approveNowHint` | Έγκριση τώρα / Ο χρήστης παίρνει ειδοποίηση και email ότι εγκρίθηκε. Αλλιώς ο λογαριασμός μένει σε αναμονή. |
| `userCreated` / `userCreatedApproved` | Ο χρήστης δημιουργήθηκε. / Ο χρήστης δημιουργήθηκε και εγκρίθηκε. |
| `createdNotApproved` | Ο χρήστης δημιουργήθηκε, αλλά η έγκριση δεν ολοκληρώθηκε. Έγκρινέ τον από τη λίστα. |
| `userDeleted` | Ο χρήστης διαγράφηκε. |
| `deleteUserText` | Ο λογαριασμός και οι ειδοποιήσεις του σβήνονται οριστικά. Αν έχει projects σε εξέλιξη, ολοκληρωμένα ή άλλο ιστορικό, η διαγραφή δεν γίνεται. |
| `deleteUserConfirm` | Διαγραφή χρήστη |
| `you` | Εσύ |

Ο τίτλος του διαλόγου είναι το υπάρχον `confirmDeleteUser(name)`. Τα μηνύματα ελέγχου πεδίων είναι τα υπάρχοντα του `el.auth` (`usernameRequired`, `usernameLength`, `emailInvalid`, `passwordShort`).

- [x] **Step 1: Failing tests στο `Users.test.tsx`** (`vi.mock('@/api/app')` και `vi.mock('@/lib/session')`, με συνδεδεμένο τον `admin`):
  - `createsAndApprovesANewUser`: συμπληρώνεις `eleni.k`, `eleni@example.test`, `longpass1`, `FREELANCER` → `createUser` με αυτές τις τιμές, μετά `setUserVerified('eleni.k', true, 'Εγκρίθηκε από τον διαχειριστή.')`, μήνυμα `userCreatedApproved`, νέα κλήση του `getUsers`.
  - `createWithoutApprovalSkipsTheSecondCall`: χωρίς το checkbox → καμία κλήση του `setUserVerified`, μήνυμα `userCreated`.
  - `createdButNotApproved`: το `setUserVerified` απορρίπτεται → η φόρμα κλείνει, μήνυμα `createdNotApproved` με τόνο σφάλματος, νέα κλήση του `getUsers`.
  - `editSendsNullPasswordWhenLeftBlank`: αλλάζεις email → `updateUser(7, { username, email: 'new@example.test', password: null, role })`.
  - `clientChecksBeforeSending`: κενό όνομα, `eleni@` και κωδικός 5 χαρακτήρων, ένα κάθε φορά → καμία κλήση API, `aria-invalid` στο πεδίο, η εστίαση πάει σε αυτό.
  - `backendRefusalShowsInTheForm`: το `createUser` απορρίπτεται με `USERNAME_TAKEN` → το ελληνικό κείμενο μέσα στη φόρμα, η φόρμα μένει ανοιχτή.
  - `ownRowHasNoEditOrDelete`: η γραμμή `admin` δείχνει «Εσύ» και κανένα από τα δύο κουμπιά. Η γραμμή ενός άλλου admin έχει «Επεξεργασία» αλλά όχι «Διαγραφή».
  - `deleteAsksFirstAndShowsRefusal`: «Διαγραφή» → διάλογος. Το `deleteUser` απορρίπτεται με `USER_IN_USE` → το κείμενο του `USER_IN_USE` μέσα στον διάλογο, και η λίστα δεν ξαναφορτώνεται.
- [x] **Step 2: `npx vitest run src/pages/admin/__tests__/Users.test.tsx`.** Αναμενόμενο: FAIL.
- [x] **Step 3: Υλοποίηση.** `react-hook-form`, με τους ίδιους κανόνες όπως στο `Register.tsx` (όνομα 3–50, email, κωδικός ≥ 8, υποχρεωτικός μόνο στη δημιουργία). Ρόλος με native `<select>` (`ADMIN`, `CLIENT`, `FREELANCER`, ετικέτες από `el.app.roles`). Το «Νέος χρήστης» μπαίνει στο `AppHead`, όπως το «Νέο project» του πελάτη. Η διαγραφή περνά από `ConfirmDialog` και το `window.confirm` φεύγει.
- [x] **Step 4: E2E a11y.** Στο `a11y.spec.ts`, μέσα στο `${role}, intercepted data` για τον admin: το `/admin/users` με ανοιχτή τη φόρμα «Νέος χρήστης», και μετά με ανοιχτό τον διάλογο διαγραφής, περνά το axe σε light και dark. Τρέχει: `API_PROXY_TARGET=http://localhost:8098 npx playwright test e2e/a11y.spec.ts -g "admin/users"`.
- [x] **Step 5: Τρέξε `Users.test.tsx`, `Admin.test.tsx`, `AdminFilters.test.tsx`.** Αναμενόμενο: PASS.
- [x] **Step 6: Commit.** `feat(admin): create, edit and delete users from the users page`.

### Task 5: projects: επεξεργασία, διαγραφή, ολοκλήρωση

**Files:**
- Create: `frontend/src/components/app/ProjectForm.tsx` (μεταφορά από το `pages/client/Projects.tsx:28-208`)
- Create: `frontend/src/pages/admin/__tests__/Projects.test.tsx`
- Modify: `frontend/src/pages/client/Projects.tsx`, `frontend/src/pages/admin/Projects.tsx`, `frontend/src/i18n/el.ts`, `frontend/e2e/a11y.spec.ts`

**Interfaces:**
- Consumes: `ConfirmDialog` (Task 3), `PROJECT_IN_USE` (Task 2), τα υπάρχοντα `updateProject`, `deleteProject`, `completeProject` του `api/app.ts`.
- Produces: `ProjectForm({ project, withImage, onSaved, onCancel }: { project: Project | null; withImage: boolean; onSaved: () => void; onCancel: () => void })`.

**Ενέργειες ανά κατάσταση:**

| Κατάσταση | Κουμπιά, με αυτή τη σειρά |
|---|---|
| `PENDING` | Έγκριση, Απόρριψη, Επεξεργασία, Διαγραφή |
| `APPROVED`, `DENIED` | Επεξεργασία, Διαγραφή |
| `IN_PROGRESS` | Ολοκλήρωση, Επεξεργασία |
| `EXPIRED` | Διαγραφή |
| `COMPLETED` | κανένα |

**Κείμενα:**

| Κλειδί | Κείμενο |
|---|---|
| `el.app.client.deadlinePast` | Η προθεσμία πρέπει να είναι σήμερα ή αργότερα. |
| `editProjectFor(t)` / `deleteProjectFor(t)` / `completeProjectFor(t)` | `Επεξεργασία project «${t}»` / `Διαγραφή project «${t}»` / `Ολοκλήρωση project «${t}»` |
| `deleteProjectTitle(t)` | `Να διαγραφεί το project «${t}»;` |
| `deleteProjectText` | Σβήνονται οριστικά το project, οι αιτήσεις του και τα βιογραφικά που στάλθηκαν μαζί τους. |
| `deleteProjectConfirm` / `projectDeleted` | Διαγραφή project / Το project διαγράφηκε. |
| `completeProjectTitle(t)` | `Να σημειωθεί ως ολοκληρωμένο το «${t}»;` |
| `completeProjectText` | Η συζήτηση δεν δέχεται πια νέα μηνύματα και ανοίγουν οι κριτικές. Ειδοποίηση παίρνει ο πελάτης. Η ενέργεια δεν αναιρείται. |
| `completeProjectConfirm` / `projectCompleted` | Ολοκλήρωση / Το project σημάνθηκε ως ολοκληρωμένο. |

- [x] **Step 1: Μεταφορά του `ProjectForm`.** Αυτούσιο, με `withImage` (ο πελάτης περνά `true`). Τρέξε τα tests του `pages/client/__tests__`. Αναμενόμενο: PASS χωρίς αλλαγή σε κανένα test. Commit: `refactor(projects): move the project form into a shared component`.
- [x] **Step 2: Failing tests στο `Projects.test.tsx`:**
  - `actionsFollowTheStatus` (`it.each` με τον πίνακα παραπάνω): ανά κατάσταση φαίνονται ακριβώς αυτά τα κουμπιά, με τα `aria-label` ανά project.
  - `completeAsksFirst`: «Ολοκλήρωση» → διάλογος με τίτλο `completeProjectTitle`. Επιβεβαίωση → `completeProject(id)`, μήνυμα `projectCompleted`, νέα κλήση του `getAllProjects`.
  - `deleteRefusalShowsTheReason`: το `deleteProject` απορρίπτεται με `PROJECT_IN_USE` → το κείμενό του μέσα στον διάλογο.
  - `adminEditHasNoImageField`: η φόρμα δεν έχει πεδίο αρχείου. Η αποθήκευση καλεί `updateProject(id, { title, description, budget, deadline })` και όχι τα `uploadProjectImage` ή `removeProjectImage`.
  - `pastDeadlineIsCaughtBeforeSaving`: `vi.setSystemTime(new Date('2026-12-02T10:00:00+02:00'))`, project `IN_PROGRESS` με προθεσμία `2026-11-20` → αποθήκευση χωρίς αλλαγή: καμία κλήση, `deadlinePast` στο πεδίο, η εστίαση στο `pr-deadline`.
- [x] **Step 3: `npx vitest run src/pages/admin/__tests__/Projects.test.tsx`.** Αναμενόμενο: FAIL.
- [x] **Step 4: Υλοποίηση.** Ο έλεγχος προθεσμίας μπαίνει στο `ProjectForm` και ισχύει και για τον πελάτη: σύγκριση της τοπικής ημερομηνίας `YYYY-MM-DD` με την τιμή του πεδίου. Στη σελίδα admin, η φόρμα ανοίγει πάνω από τη λίστα με `withImage={false}`, και το κουμπί έχει id `pr-edit-${id}`, για να γυρίσει εκεί η εστίαση. Διαγραφή και ολοκλήρωση περνούν από `ConfirmDialog`.
- [x] **Step 5: E2E a11y.** Στο ίδιο `describe` του Task 4: το `/admin/projects` με ανοιχτή τη φόρμα επεξεργασίας, και μετά με ανοιχτό τον διάλογο ολοκλήρωσης, περνά το axe σε light και dark.
- [x] **Step 6: Τρέξε `Projects.test.tsx`, `Admin.test.tsx`, τα tests του πελάτη και το E2E του Step 5.** Αναμενόμενο: PASS.
- [x] **Step 7: Commit.** `feat(admin): edit, delete and complete projects from the projects page`.

### Task 6: ο τίτλος project στα 320px

**Files:**
- Modify: `frontend/src/components/app/ProjectRow.tsx:36`

- [x] **Step 1: Δες το test να αποτυγχάνει.** `API_PROXY_TARGET=http://localhost:8098 npx playwright test e2e/responsive.spec.ts -g "admin/projects"`. Αναμενόμενο: FAIL μόνο στα 320px, με το `h3` του «φυσικοθεραπευτηρίου» στη λίστα `cut`.
- [x] **Step 2: Διόρθωση.** Οι κλάσεις των Αποφάσεων στο `h3`.
- [x] **Step 3: Τρέξε ξανά το ίδιο, και μετά με `-g "projects|work"`** για τις σελίδες πελάτη και freelancer που χρησιμοποιούν τον `ProjectRow`. Αναμενόμενο: PASS.
- [x] **Step 4: Commit.** `fix(ui): let long Greek words in project titles wrap at 320px`.

### Task 7: τελικός έλεγχος και self-review

- [x] **Step 1: Πλήρης σουίτα.** `./mvnw verify`, και στο `frontend` `npx vitest run`, `npx tsc -b`, `npm run lint`. Αναμενόμενο: όλα πράσινα. Οι αριθμοί μπαίνουν στο handoff.
- [x] **Step 2: Έγκριση του owner για το :3020.** Ρωτάς πριν από κάθε build. Με «ναι»: backup της βάσης του αντιγράφου στο `ergohub-backups/`, build των images backend και frontend από το `redesign` (περιλαμβάνει και το `fd2c225`), επανεκκίνηση με το `compose.sh`, πρώτα το backend και μετά το frontend.
- [x] **Step 3: Έλεγχος στο :3020.** Ένα screenshot desktop και ένα 375px για κάθε οθόνη: `/admin/users` με ανοιχτή τη φόρμα, `/admin/projects` με ανοιχτό τον διάλογο, σε light και dark. Μετά, στο background (περίπου 12 λεπτά): `E2E_BASE_URL=http://localhost:3020 API_PROXY_TARGET=http://localhost:8098 E2E_ADMIN_USER=admin E2E_ADMIN_PASS=admin123 npx playwright test e2e/a11y.spec.ts e2e/keyboard.spec.ts e2e/responsive.spec.ts`. Αν πέσει κάποιο test έξω από τις δύο σελίδες, το αναφέρεις και δεν το διορθώνεις σε αυτή τη φάση.
- [x] **Step 4: Self-review.** Φορτώνεις `accessibility-review` και `vercel-web-design-guidelines`. Περνάς το `git diff` της φάσης απέναντι σε αυτό το πλάνο: κάθε απόφαση υλοποιήθηκε, κάθε γραμμή του Review Focus έχει το test της, κανένα αγγλικό μήνυμα του server δεν φτάνει στο UI. Ό,τι βρεθεί διορθώνεται σε δικό του commit, με το test του.
- [x] **Step 5: Tick.** Τα τέσσερα checkbox της Φάσης C στο `2026-11-28-audit-closure.md`, και η απόφαση για τη διαγραφή στον πίνακα του owner. Commit: `docs(plan): mark phase C admin screens done`.

## Μετά τη Φάση C

Ένα ξεχωριστό commit καθαρισμού, με δικό του μικρό πλάνο: το lightbox του `/freelancers/:username` σε landscape, το `border-solid` στα `Markdown.tsx` και `PolicyBody.tsx`, το `FilterSelect` με `sm:w-52`, και τα `_` και `%` στην αναζήτηση παραλήπτη.

- [x] Έγινε στις 2-12 με το `2026-12-02-cleanup-after-phase-c.md` (commits `b5a8266`..`8c2a31c`). Μαζί και ο διάλογος αδράνειας και το `PanelLoading`, που έπαιρναν `min-height: 100dvh` όπως ο `ConfirmDialog`.
