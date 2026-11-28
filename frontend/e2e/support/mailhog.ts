/** Reads the mail the real stack sent, from MailHog's API. */
const mailhog = process.env.E2E_MAILHOG_URL ?? 'http://localhost:8032';

type Item = {
  Content: { Headers: Record<string, string[]>; Body: string };
  Created: string;
};

function decodeQuotedPrintable(text: string): string {
  const joined = text.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < joined.length; i++) {
    if (joined[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))) {
      bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(...Buffer.from(joined[i], 'utf8'));
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

function decodeBody(item: Item): string {
  const encoding = (item.Content.Headers['Content-Transfer-Encoding']?.[0] ?? '').toLowerCase();
  if (encoding === 'base64') return Buffer.from(item.Content.Body.replace(/\s+/g, ''), 'base64').toString('utf8');
  if (encoding === 'quoted-printable') return decodeQuotedPrintable(item.Content.Body);
  return item.Content.Body;
}

/** RFC 2047 encoded words, as in "=?UTF-8?B?...?=". */
function decodeSubject(raw: string): string {
  return raw
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_all, _charset, kind: string, text: string) =>
      kind.toUpperCase() === 'B'
        ? Buffer.from(text, 'base64').toString('utf8')
        : decodeQuotedPrintable(text.replace(/_/g, ' ')),
    );
}

/** The newest message to the address; waits for it, because the backend sends after the response. */
export async function latestMailTo(address: string, timeoutMs = 15_000): Promise<{ subject: string; body: string }> {
  const url = `${mailhog}/api/v2/search?kind=to&query=${encodeURIComponent(address)}`;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let items: Item[];
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`status ${response.status}`);
      items = ((await response.json()) as { items: Item[] }).items;
    } catch (error) {
      throw new Error(`MailHog does not answer at ${mailhog} (set E2E_MAILHOG_URL): ${(error as Error).message}`);
    }
    const newest = [...items].sort((a, b) => b.Created.localeCompare(a.Created))[0];
    if (newest) {
      return { subject: decodeSubject(newest.Content.Headers.Subject?.[0] ?? ''), body: decodeBody(newest) };
    }
    if (Date.now() > deadline) throw new Error(`no mail to ${address} reached MailHog within ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}
