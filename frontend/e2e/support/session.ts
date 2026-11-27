/** What global setup, teardown and the flow helpers share. */
export type Account = { username: string; password: string };
export type Role = 'admin' | 'client' | 'freelancer';
export type Accounts = Partial<Record<Role, Account>> & { stamp?: string };

export const base = process.env.E2E_BASE_URL ?? 'http://localhost:3010';
export const accountsFile = 'e2e/.auth/accounts.json';

export function adminFromEnv(): Account | undefined {
  const username = process.env.E2E_ADMIN_USER;
  const password = process.env.E2E_ADMIN_PASS;
  return username && password ? { username, password } : undefined;
}

export async function send(method: string, path: string, token?: string, body?: unknown): Promise<Response> {
  return fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export async function tokenFor({ username, password }: Account): Promise<string> {
  const login = await send('POST', '/api/login', undefined, { username, password });
  if (!login.ok) throw new Error(`login of ${username} failed with ${login.status}`);
  return ((await login.json()) as { token: string }).token;
}
