import { mkdirSync, writeFileSync } from 'node:fs';

type Account = { username: string; password: string };
type Accounts = { client?: Account; freelancer?: Account; admin?: Account };

const base = process.env.E2E_BASE_URL ?? 'http://localhost:3010';

async function post(path: string, body: unknown, token?: string) {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}

export default async function globalSetup() {
  const accounts: Accounts = {};
  const adminUser = process.env.E2E_ADMIN_USER;
  const adminPass = process.env.E2E_ADMIN_PASS;

  if (adminUser && adminPass) {
    const login = await post('/api/login', { username: adminUser, password: adminPass });
    if (login.ok) {
      const { token } = (await login.json()) as { token: string };
      accounts.admin = { username: adminUser, password: adminPass };
      const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
      const password = `E2e-${stamp}-pw`;
      for (const [key, role, prefix] of [
        ['client', 'CLIENT', 'e2e_cl_'],
        ['freelancer', 'FREELANCER', 'e2e_fl_'],
      ] as const) {
        const username = `${prefix}${stamp}`;
        const reg = await post('/api/register', { username, email: `${username}@example.test`, password, role });
        if (!reg.ok) continue;
        const verify = await fetch(`${base}/api/user/${username}/verify`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ verified: true, reason: 'E2E test account' }),
        });
        if (verify.ok) accounts[key] = { username, password };
      }
    }
  }

  // Existing local accounts (for example the seeded demo ones) can be used without an admin.
  for (const key of ['client', 'freelancer'] as const) {
    const username = process.env[`E2E_${key.toUpperCase()}_USER`];
    const password = process.env[`E2E_${key.toUpperCase()}_PASS`];
    if (username && password) accounts[key] = { username, password };
  }

  mkdirSync('e2e/.auth', { recursive: true });
  writeFileSync('e2e/.auth/accounts.json', JSON.stringify(accounts, null, 2));
}
