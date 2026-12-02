/**
 * A stand-in for GitHub, for end-to-end runs only (docker/docker-compose.e2e-oauth.yml).
 * Each browser says who it is with the `fake_user` cookie, so parallel runs share no state:
 * base64url JSON { id, email, deny? }.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const grants = new Map(); // code -> { user, challenge }
const tokens = new Map(); // access token -> user

const reply = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

const read = (req) =>
  new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => (data += chunk));
    req.on('end', () => resolve(data));
  });

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://fake');
  if (url.pathname === '/authorize') {
    const cookie = /(?:^|;\s*)fake_user=([\w-]+)/.exec(req.headers.cookie ?? '');
    if (!cookie) return reply(res, 400, { error: 'no fake_user cookie' });
    const user = JSON.parse(Buffer.from(cookie[1], 'base64url').toString());
    const back = new URL(url.searchParams.get('redirect_uri'));
    back.searchParams.set('state', url.searchParams.get('state'));
    if (user.deny) {
      back.searchParams.set('error', 'access_denied');
    } else {
      const code = randomUUID();
      grants.set(code, { user, challenge: url.searchParams.get('code_challenge') });
      back.searchParams.set('code', code);
    }
    res.writeHead(302, { Location: back.toString() });
    return res.end();
  }
  if (url.pathname === '/token' && req.method === 'POST') {
    const form = new URLSearchParams(await read(req));
    const grant = grants.get(form.get('code'));
    grants.delete(form.get('code'));
    const proof = createHash('sha256')
      .update(form.get('code_verifier') ?? '')
      .digest('base64url');
    if (!grant || proof !== grant.challenge) return reply(res, 400, { error: 'invalid_grant' });
    const token = randomUUID();
    tokens.set(token, grant.user);
    return reply(res, 200, { access_token: token, token_type: 'bearer' });
  }
  const user = tokens.get((req.headers.authorization ?? '').replace(/^Bearer /i, ''));
  if (url.pathname === '/user') return user ? reply(res, 200, { id: user.id }) : reply(res, 401, {});
  if (url.pathname === '/user/emails') {
    return user ? reply(res, 200, [{ email: user.email, primary: true, verified: true }]) : reply(res, 401, {});
  }
  return reply(res, 404, {});
}).listen(Number(process.env.PORT ?? 3999));
