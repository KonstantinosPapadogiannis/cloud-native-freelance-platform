import { el } from '../el';

// Section 11 of the sign-in design fixes these texts.
test.each([
  [
    'wrong name or password',
    el.auth.invalidCredentialsWithProviders,
    'Λάθος όνομα χρήστη ή κωδικός. Αν γράφτηκες με Google, GitHub ή Microsoft, χρησιμοποίησε το αντίστοιχο κουμπί.',
  ],
  [
    'awaiting approval',
    el.errors.byCode.ACCOUNT_PENDING,
    'Ο λογαριασμός σου δεν έχει εγκριθεί ακόμα. Θα μπορείς να συνδεθείς μόλις τον εγκρίνει ο admin.',
  ],
  ['idle', el.auth.signedOutIdle(30), 'Αποσυνδέθηκες επειδή δεν υπήρχε δραστηριότητα για 30 λεπτά.'],
  ['cancelled at the provider', el.oauth.cancelled('Google'), 'Η σύνδεση με Google ακυρώθηκε.'],
  ['provider failure', el.oauth.failed('Google'), 'Δεν ολοκληρώθηκε η σύνδεση με Google. Δοκίμασε ξανά.'],
  [
    'email in use',
    el.oauth.emailInUse('Google'),
    'Υπάρχει ήδη λογαριασμός με αυτό το email. Συνδέσου όπως συνήθως και πρόσθεσε το Google από την Ασφάλεια λογαριασμού.',
  ],
  ['passkey cancelled', el.passkeys.cancelled, 'Η σύνδεση με passkey ακυρώθηκε.'],
  [
    'unknown passkey',
    el.errors.byCode.PASSKEY_UNKNOWN,
    'Αυτό το passkey δεν αντιστοιχεί σε λογαριασμό. Συνδέσου με άλλον τρόπο.',
  ],
  ['last method', el.oauth.lastMethod, 'Δεν γίνεται να αφαιρέσεις τον μοναδικό τρόπο σύνδεσης. Πρόσθεσε πρώτα άλλον.'],
  ['sign in again', el.oauth.reauth, 'Για λόγους ασφαλείας, συνδέσου ξανά για να κάνεις αυτή την αλλαγή.'],
])('%s', (_case, actual, expected) => {
  expect(actual).toBe(expected);
});

test('approval is explained the same way for every method', () => {
  expect(el.errors.byCode.ACCOUNT_PENDING).toBe(el.auth.notVerified);
});
