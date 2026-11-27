import { mkdirSync, writeFileSync } from 'node:fs';
import { accountsFile, adminFromEnv, send, tokenFor, type Accounts } from './support/session';

export default async function globalSetup() {
  // Local time, HHMMSS: the mark of everything this run creates.
  const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
  const accounts: Accounts = { stamp };
  const admin = adminFromEnv();

  if (admin) {
    // Wrong credentials stop the run here instead of failing every test later.
    const token = await tokenFor(admin);
    accounts.admin = admin;
    const password = `E2e-${stamp}-pw`;
    for (const role of ['client', 'freelancer'] as const) {
      const username = `e2e_${role}_${stamp}`;
      const reg = await send('POST', '/api/register', undefined, {
        username,
        email: `${username}@example.test`,
        password,
        role: role.toUpperCase(),
      });
      if (!reg.ok) throw new Error(`registration of ${username} failed with ${reg.status}`);
      const verify = await send('PUT', `/api/user/${username}/verify`, token, {
        verified: true,
        reason: 'E2E test account',
      });
      if (!verify.ok) throw new Error(`verification of ${username} failed with ${verify.status}`);
      accounts[role] = { username, password };
    }
  }

  // Existing local accounts (for example the seeded demo ones) can be used without an admin.
  for (const role of ['client', 'freelancer'] as const) {
    const username = process.env[`E2E_${role.toUpperCase()}_USER`];
    const password = process.env[`E2E_${role.toUpperCase()}_PASS`];
    if (username && password) accounts[role] = { username, password };
  }

  mkdirSync('e2e/.auth', { recursive: true });
  writeFileSync(accountsFile, JSON.stringify(accounts, null, 2));
}
