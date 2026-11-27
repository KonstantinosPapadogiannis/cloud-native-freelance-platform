/** Removes what this run created, as far as the API allows (decision D2). */
import { readFileSync } from 'node:fs';
import { accountsFile, adminFromEnv, send, tokenFor, type Accounts } from './support/session';

export default async function globalTeardown() {
  const admin = adminFromEnv();
  const { stamp } = JSON.parse(readFileSync(accountsFile, 'utf8')) as Accounts;
  if (!admin || !stamp) return;
  const token = await tokenFor(admin);
  const kept: string[] = [];

  const list = async <T>(path: string): Promise<T[]> => {
    const res = await send('GET', path, token);
    if (!res.ok) throw new Error(`teardown: GET ${path} answered ${res.status}`);
    return (await res.json()) as T[];
  };
  const remove = async (path: string, label: string) => {
    const res = await send('DELETE', path, token);
    if (res.ok) return;
    const { code } = (await res.json().catch(() => ({}))) as { code?: string };
    // A user with completed work, and a project with messages or reports, stay by design.
    if (code !== 'USER_IN_USE' && code !== 'PROJECT_WRONG_STATE') kept.push(`${label}: ${res.status} ${code ?? ''}`);
  };

  for (const p of await list<{ id: number; title: string }>('/api/project/allProjects')) {
    if (p.title.startsWith(`E2E ${stamp} `)) await remove(`/api/project/${p.id}`, p.title);
  }
  const mine = new RegExp(`^e2e_[a-z0-9]+_${stamp}$`);
  for (const u of await list<{ id: number; username: string }>('/api/user/all')) {
    if (mine.test(u.username)) await remove(`/api/user/${u.id}`, u.username);
  }
  if (kept.length) console.warn(`teardown left behind:\n  ${kept.join('\n  ')}`);
}
