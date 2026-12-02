import { el } from '../../i18n/el';
import { oauthMessage, providerName } from '../oauthMessages';

test('uses the design texts for each case', () => {
  expect(oauthMessage('OAUTH_CANCELLED', 'google')).toBe('Η σύνδεση με Google ακυρώθηκε.');
  expect(oauthMessage('OAUTH_PROVIDER_ERROR', 'google')).toBe('Δεν ολοκληρώθηκε η σύνδεση με Google. Δοκίμασε ξανά.');
  expect(oauthMessage('OAUTH_EMAIL_IN_USE', 'google')).toBe(
    'Υπάρχει ήδη λογαριασμός με αυτό το email. Συνδέσου όπως συνήθως και πρόσθεσε το Google από την Ασφάλεια λογαριασμού.',
  );
  expect(oauthMessage('LAST_SIGN_IN_METHOD')).toBe(
    'Δεν γίνεται να αφαιρέσεις τον μοναδικό τρόπο σύνδεσης. Πρόσθεσε πρώτα άλλον.',
  );
  expect(oauthMessage('REAUTH_REQUIRED')).toBe('Για λόγους ασφαλείας, συνδέσου ξανά για να κάνεις αυτή την αλλαγή.');
});

test('a throttled provider button says to wait', () => {
  expect(oauthMessage('TOO_MANY_REQUESTS', 'github')).toBe(el.errors.byCode.TOO_MANY_REQUESTS);
});

test('every backend code has its own text', () => {
  const codes = [
    'OAUTH_CANCELLED',
    'OAUTH_PROVIDER_ERROR',
    'OAUTH_FLOW_EXPIRED',
    'OAUTH_EMAIL_IN_USE',
    'OAUTH_IDENTITY_IN_USE',
    'OAUTH_NOT_ALLOWED',
    'OAUTH_PROVIDER_ALREADY_LINKED',
    'LAST_SIGN_IN_METHOD',
    'REAUTH_REQUIRED',
    'ACCOUNT_PENDING',
  ];
  expect(new Set(codes.map((code) => oauthMessage(code, 'github'))).size).toBe(codes.length);
});

test('unknown codes and providers fall back without echoing the input', () => {
  const text = oauthMessage('<script>', 'evil.example');
  expect(text).toBe('Δεν ολοκληρώθηκε η σύνδεση με τον πάροχο. Δοκίμασε ξανά.');
  expect(oauthMessage('constructor', 'toString')).toBe(text);
  expect(providerName('toString')).toBeNull();
  expect(providerName('microsoft')).toBe('Microsoft');
});
