import { forgetUser } from '../forgetUser';
import { getPendingLogin, pendingLoginFor, setPendingLogin } from '../pendingLogin';

const fetchMock = vi.fn();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('keeps what belongs to the device and nothing of the user', () => {
  localStorage.setItem('token', 'abc');
  localStorage.setItem('username', 'maria');
  localStorage.setItem('ergohub.session.deadline', '1');
  localStorage.setItem('ergohub.session.reported', '1');
  localStorage.setItem('ergohub.theme', 'dark');
  localStorage.setItem('ergohub.assistant.dismissed', '1');
  setPendingLogin('maria', 'ticket-1');

  forgetUser();

  expect(Object.keys(localStorage).sort()).toEqual(['ergohub.assistant.dismissed', 'ergohub.theme']);
  expect(getPendingLogin()).toBeNull();
});

test('drops an unfinished provider sign-up and does not care whether that succeeds', () => {
  fetchMock.mockRejectedValue(new TypeError('offline'));

  expect(() => forgetUser()).not.toThrow();

  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toMatch(/\/api\/oauth\/session$/);
  expect(init).toMatchObject({ method: 'DELETE', keepalive: true });
});

test('a pending page that greets nobody gets no stored credentials, and they are dropped', () => {
  setPendingLogin('maria', 'ticket-1');
  expect(pendingLoginFor(undefined)).toBeNull();
  expect(getPendingLogin()).toBeNull();
});
