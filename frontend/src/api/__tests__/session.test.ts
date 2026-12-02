import { logout } from '@/lib/session';
import { getPendingLogin, setPendingLogin } from '@/lib/pendingLogin';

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

  const calls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/logout'));
  expect(calls).toHaveLength(1);
  const [, init] = calls[0];
  expect(init).toMatchObject({ method: 'POST', keepalive: true });
  expect(new Headers(init.headers).get('Authorization')).toBe('Bearer abc');
  expect(localStorage.getItem('token')).toBeNull();
  expect(assign).toHaveBeenCalledWith('/login');
});

// The server closes the chat socket and refuses pending requests before its logout answer arrives; a token that
// is still stored at that point reads as an expired session and redirects to /login?expired=1.
test('logoutDropsTheTokenBeforeTheServerAnswers', async () => {
  localStorage.setItem('token', 'abc');
  let answer: (r: Response) => void = () => {};
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url.endsWith('/api/logout')
        ? new Promise<Response>((resolve) => (answer = resolve))
        : Promise.resolve(new Response(null, { status: 204 })),
    ),
  );

  const done = logout();

  expect(localStorage.getItem('token')).toBeNull();
  expect(assign).not.toHaveBeenCalled();
  answer(new Response(null, { status: 204 }));
  await done;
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

  expect(fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.endsWith('/api/logout'))).toEqual([]);
  expect(assign).toHaveBeenCalledWith('/login');
});

test('logout leaves no name or password of the user behind', async () => {
  localStorage.setItem('token', 'abc');
  localStorage.setItem('username', 'maria');
  setPendingLogin('maria', 'secret1');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));

  await logout();

  expect(localStorage.getItem('username')).toBeNull();
  expect(getPendingLogin()).toBeNull();
});
