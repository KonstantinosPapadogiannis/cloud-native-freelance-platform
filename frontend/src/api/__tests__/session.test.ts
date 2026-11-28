import { logout } from '@/lib/session';

const assign = vi.fn();

beforeEach(() => {
  localStorage.clear();
  assign.mockReset();
  vi.stubGlobal('location', { ...window.location, assign });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('logoutCallsTheServerThenClearsTheToken', async () => {
  localStorage.setItem('token', 'abc');
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetchMock);

  await logout();

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toMatch(/\/api\/logout$/);
  expect(init).toMatchObject({ method: 'POST', keepalive: true });
  expect(new Headers(init.headers).get('Authorization')).toBe('Bearer abc');
  expect(localStorage.getItem('token')).toBeNull();
  expect(assign).toHaveBeenCalledWith('/login');
});

test.each([
  ['refuses', () => Promise.resolve(new Response(null, { status: 401 }))],
  ['is unreachable', () => Promise.reject(new TypeError('Failed to fetch'))],
])('logoutSignsOutEvenWhenTheServer %s', async (_, answer) => {
  localStorage.setItem('token', 'abc');
  vi.stubGlobal('fetch', vi.fn(answer));

  await logout();

  expect(localStorage.getItem('token')).toBeNull();
  expect(assign).toHaveBeenCalledWith('/login');
});

test('logout without a token does not call the server', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);

  await logout();

  expect(fetchMock).not.toHaveBeenCalled();
  expect(assign).toHaveBeenCalledWith('/login');
});
