import { AxiosError, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';
import { api, ApiError, setSessionExpiredHandler } from '../client';
import { el } from '../../i18n/el';

// setupTests.js mocks axios for every test; this file needs the real library.
vi.unmock('axios');

function respond(status: number, data: unknown): AxiosAdapter {
  return (config: InternalAxiosRequestConfig) => {
    const response = { status, data, statusText: '', headers: {}, config };
    if (status < 400) return Promise.resolve(response);
    return Promise.reject(new AxiosError('fail', 'ERR_BAD_RESPONSE', config, null, response));
  };
}

function networkDown(): AxiosAdapter {
  return (config) => Promise.reject(new AxiosError('down', 'ERR_NETWORK', config));
}

beforeEach(() => {
  localStorage.clear();
});

// Runs before any test replaces the handler.
test('an expired session leaves no name or password of the user behind', async () => {
  localStorage.setItem('token', 'abc');
  localStorage.setItem('username', 'maria');
  sessionStorage.setItem('ergohub.pendingLogin', '{"username":"maria","password":"secret1"}');
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));

  await expect(api.get('/api/x', { adapter: respond(401, {}) })).rejects.toBeInstanceOf(ApiError);

  expect(assign).toHaveBeenCalledWith('/login?expired=1');
  expect(localStorage.getItem('username')).toBeNull();
  expect(sessionStorage.getItem('ergohub.pendingLogin')).toBeNull();
  vi.unstubAllGlobals();
});

test('attaches the bearer token when one is stored', async () => {
  localStorage.setItem('token', 'abc');
  const seen = vi.fn(respond(200, {}));
  await api.get('/api/x', { adapter: seen });
  expect(seen.mock.calls[0][0].headers.Authorization).toBe('Bearer abc');
});

test('sends no Authorization header without a token', async () => {
  const seen = vi.fn(respond(200, {}));
  await api.get('/api/x', { adapter: seen });
  expect(seen.mock.calls[0][0].headers.Authorization).toBeUndefined();
});

test('maps a known error code to its Greek message', async () => {
  await expect(
    api.put('/api/p/1', {}, { adapter: respond(409, { code: 'PROJECT_WRONG_STATE' }) }),
  ).rejects.toMatchObject({
    status: 409,
    code: 'PROJECT_WRONG_STATE',
    message: el.errors.byCode.PROJECT_WRONG_STATE,
  });
});

test('falls back to the status message for an unknown code', async () => {
  await expect(api.get('/api/p/1', { adapter: respond(404, { code: 'SOMETHING_NEW' }) })).rejects.toMatchObject({
    status: 404,
    code: 'SOMETHING_NEW',
    message: el.errors.byStatus[404],
  });
});

test('handles the empty 403 body the backend sends today', async () => {
  await expect(api.get('/api/p', { adapter: respond(403, '') })).rejects.toMatchObject({
    status: 403,
    code: null,
    message: el.errors.byStatus[403],
  });
});

test('handles an HTML 502 page from nginx', async () => {
  await expect(api.get('/api/p', { adapter: respond(502, '<html>Bad Gateway</html>') })).rejects.toMatchObject({
    status: 502,
    code: null,
    message: el.errors.byStatus[500],
  });
});

test('reports a network failure', async () => {
  await expect(api.get('/api/p', { adapter: networkDown() })).rejects.toMatchObject({
    status: null,
    message: el.errors.network,
  });
});

test('passes field errors through on 400', async () => {
  await expect(api.post('/api/p', {}, { adapter: respond(400, { errors: { title: 'x' } }) })).rejects.toMatchObject({
    status: 400,
    fields: { title: 'x' },
  });
});

test('always rejects with an ApiError', async () => {
  await expect(api.get('/api/p', { adapter: respond(500, null) })).rejects.toBeInstanceOf(ApiError);
});

test('a 401 for a token we already dropped does not end the session again', async () => {
  const onExpired = vi.fn();
  setSessionExpiredHandler(onExpired);
  localStorage.setItem('token', 'abc');
  const signedOutMeanwhile: AxiosAdapter = (config) => {
    localStorage.removeItem('token');
    return respond(401, '')(config);
  };
  await expect(api.get('/api/me', { adapter: signedOutMeanwhile })).rejects.toMatchObject({ status: 401 });
  expect(onExpired).not.toHaveBeenCalled();
});

test('401 on an authenticated request ends the session', async () => {
  const onExpired = vi.fn();
  setSessionExpiredHandler(onExpired);
  localStorage.setItem('token', 'abc');
  await expect(api.get('/api/me', { adapter: respond(401, '') })).rejects.toMatchObject({
    status: 401,
    message: el.errors.sessionExpired,
  });
  expect(onExpired).toHaveBeenCalledTimes(1);
});

test('401 from the login endpoint is not a session expiry', async () => {
  const onExpired = vi.fn();
  setSessionExpiredHandler(onExpired);
  localStorage.setItem('token', 'abc');
  await expect(api.post('/api/login', {}, { adapter: respond(401, '') })).rejects.toMatchObject({
    status: 401,
    message: el.errors.byStatus[401],
  });
  expect(onExpired).not.toHaveBeenCalled();
});

test('401 without a token is not a session expiry', async () => {
  const onExpired = vi.fn();
  setSessionExpiredHandler(onExpired);
  await expect(api.get('/api/me', { adapter: respond(401, '') })).rejects.toMatchObject({
    status: 401,
    message: el.errors.byStatus[401],
  });
  expect(onExpired).not.toHaveBeenCalled();
});

test('public endpoints are called without the token, so a stale token cannot end the session', async () => {
  localStorage.setItem('token', 'stale');
  const seen = vi.fn(respond(200, {}));
  await api.get('/api/public/stats', { adapter: seen });
  expect(seen.mock.calls[0][0].headers.Authorization).toBeUndefined();
  expect(localStorage.getItem('token')).toBe('stale');
});

test('policy reads carry the token, so a signed-in caller also gets the policies of their role', async () => {
  localStorage.setItem('token', 'live');
  const seen = vi.fn(respond(200, []));
  await api.get('/api/public/policies', { adapter: seen });
  expect(seen.mock.calls[0][0].headers.Authorization).toBe('Bearer live');
});

test('password reset calls go out without the token', async () => {
  localStorage.setItem('token', 'stale');
  const seen = vi.fn(respond(202, {}));
  await api.post('/api/password/forgot', { email: 'a@b.gr' }, { adapter: seen });
  expect(seen.mock.calls[0][0].headers.Authorization).toBeUndefined();
});

test('an account that lost its approval is sent to sign in', async () => {
  const onExpired = vi.fn();
  setSessionExpiredHandler(onExpired);
  localStorage.setItem('token', 'revoked-user-token');
  const body = { code: 'ACCOUNT_PENDING' };
  await expect(api.get('/api/me', { adapter: respond(403, body) })).rejects.toMatchObject({
    status: 403,
    message: el.errors.byCode.ACCOUNT_PENDING,
  });
  expect(onExpired).toHaveBeenCalledWith('pending');
});

test('a session that went idle ends with the idle reason', async () => {
  const onExpired = vi.fn();
  setSessionExpiredHandler(onExpired);
  localStorage.setItem('token', 'abc');
  await expect(api.get('/api/me', { adapter: respond(401, { code: 'SESSION_IDLE' }) })).rejects.toMatchObject({
    status: 401,
  });
  expect(onExpired).toHaveBeenCalledWith('idle');
});

test('a plain 401 still ends the session as expired', async () => {
  const onExpired = vi.fn();
  setSessionExpiredHandler(onExpired);
  localStorage.setItem('token', 'abc');
  await expect(api.get('/api/me', { adapter: respond(401, { code: 'UNAUTHENTICATED' }) })).rejects.toBeInstanceOf(
    ApiError,
  );
  expect(onExpired).toHaveBeenCalledTimes(1);
  expect(onExpired).not.toHaveBeenCalledWith('idle');
});

// A download asks for a Blob, so axios hands the server's error body over as one too.
const asFile = (body: string, type = 'application/json') => new Blob([body], { type });

test('a refused download keeps the error code of the server', async () => {
  const get = api.get('/api/chat/1/attachment', {
    responseType: 'blob',
    adapter: respond(404, asFile('{"code":"NOT_FOUND"}')),
  });
  await expect(get).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND', message: el.errors.byStatus[404] });
});

test('a download that finds the session idle says so', async () => {
  const onExpired = vi.fn();
  setSessionExpiredHandler(onExpired);
  localStorage.setItem('token', 'abc');
  const get = api.get('/api/cv', { responseType: 'blob', adapter: respond(401, asFile('{"code":"SESSION_IDLE"}')) });
  await expect(get).rejects.toMatchObject({ status: 401 });
  expect(onExpired).toHaveBeenCalledWith('idle');
});

test('a download refused by something that sends no JSON gets the status message', async () => {
  const get = api.get('/api/cv', { responseType: 'blob', adapter: respond(502, asFile('<html>', 'text/html')) });
  await expect(get).rejects.toMatchObject({ status: 502, code: null });
});
