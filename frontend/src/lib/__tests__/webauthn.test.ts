import { ApiError } from '@/api/ApiError';
import { el } from '@/i18n/el';
import { createPasskey, getPasskey, passkeyMessage, passkeysSupported } from '../webauthn';

const bytes = (...values: number[]) => new Uint8Array(values).buffer;
const numbers = (buffer: BufferSource) => [...new Uint8Array(buffer as ArrayBuffer)];

const create = vi.fn();
const get = vi.fn();

beforeEach(() => {
  vi.stubGlobal('PublicKeyCredential', class {});
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: { create, get } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'credentials');
});

const answer = (response: object) => ({
  id: 'AQID',
  rawId: bytes(1, 2, 3),
  type: 'public-key',
  authenticatorAttachment: 'platform',
  getClientExtensionResults: () => ({ credProps: { rk: true } }),
  response,
});

test('supported only where the browser has WebAuthn', () => {
  expect(passkeysSupported()).toBe(true);
  vi.stubGlobal('PublicKeyCredential', undefined);
  expect(passkeysSupported()).toBe(false);
});

test('creating decodes the options and encodes the credential', async () => {
  create.mockResolvedValue(
    answer({
      clientDataJSON: bytes(251, 255),
      attestationObject: bytes(4, 5),
      getTransports: () => ['internal'],
    }),
  );

  const credential = await createPasskey({
    challenge: '-_8',
    rp: { id: 'localhost', name: 'ErgoHub' },
    user: { id: 'BwgJ', name: 'maria', displayName: 'maria' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    excludeCredentials: [{ type: 'public-key', id: 'AQID' }],
    hints: null,
  });

  const sent = create.mock.calls[0][0].publicKey;
  expect(numbers(sent.challenge)).toEqual([251, 255]);
  expect(numbers(sent.user.id)).toEqual([7, 8, 9]);
  expect(numbers(sent.excludeCredentials[0].id)).toEqual([1, 2, 3]);
  expect(sent.rp.id).toBe('localhost');
  expect('hints' in sent).toBe(false);
  expect(credential).toEqual({
    id: 'AQID',
    rawId: 'AQID',
    type: 'public-key',
    authenticatorAttachment: 'platform',
    clientExtensionResults: { credProps: { rk: true } },
    response: { clientDataJSON: '-_8', attestationObject: 'BAU', transports: ['internal'] },
  });
});

test('signing in encodes the assertion with its user handle', async () => {
  get.mockResolvedValue(
    answer({
      clientDataJSON: bytes(251, 255),
      authenticatorData: bytes(4, 5),
      signature: bytes(6),
      userHandle: bytes(7, 8, 9),
    }),
  );

  const credential = await getPasskey({ challenge: 'AQID', rpId: 'localhost', allowCredentials: [] });

  expect(numbers(get.mock.calls[0][0].publicKey.challenge)).toEqual([1, 2, 3]);
  expect(credential.response).toEqual({
    clientDataJSON: '-_8',
    authenticatorData: 'BAU',
    signature: 'Bg',
    userHandle: 'BwgJ',
  });
});

test('a browser that returns nothing counts as cancelled', async () => {
  get.mockResolvedValue(null);
  const failure = await getPasskey({ challenge: 'AQID' }).catch((e: unknown) => e);
  expect(passkeyMessage(failure)).toBe('Η σύνδεση με passkey ακυρώθηκε.');
});

test.each([
  ['a cancelled prompt', new DOMException('', 'NotAllowedError'), 'Η σύνδεση με passkey ακυρώθηκε.'],
  ['an aborted prompt', new DOMException('', 'AbortError'), 'Η σύνδεση με passkey ακυρώθηκε.'],
  ['a passkey already here', new DOMException('', 'InvalidStateError'), el.passkeys.onThisDevice],
  [
    'an unknown passkey',
    new ApiError('', 401, 'PASSKEY_UNKNOWN', null),
    'Αυτό το passkey δεν αντιστοιχεί σε λογαριασμό. Συνδέσου με άλλον τρόπο.',
  ],
  ['a failed assertion', new ApiError('', 401, 'PASSKEY_FAILED', null), el.errors.byCode.PASSKEY_FAILED],
  ['a pending account', new ApiError('', 403, 'ACCOUNT_PENDING', null), el.auth.notVerified],
  ['an old sign-in', new ApiError('', 403, 'REAUTH_REQUIRED', null), el.oauth.reauth],
  ['the last method', new ApiError('', 409, 'LAST_SIGN_IN_METHOD', null), el.oauth.lastMethod],
  ['too many attempts', new ApiError('', 429, 'TOO_MANY_REQUESTS', null), el.errors.byStatus[429]],
  ['a server failure', new ApiError('', 500, null, null), el.errors.byStatus[500]],
  ['no connection', new ApiError('', null, null, null), el.errors.network],
  ['anything else', new Error('boom'), el.passkeys.failed],
])('%s has its own text', (_name, failure, text) => {
  expect(passkeyMessage(failure)).toBe(text);
});
