#!/usr/bin/env python3
"""Create two demo accounts (demo_client, demo_freelancer) so the owner can review the other dashboards.

Nothing is invented or read from a database: it registers through the public API, then verifies the
accounts with the admin credentials the owner passes in. The demo password also comes from the owner.

  ADMIN_USER=... ADMIN_PASS=... DEMO_PASS=... python3 scripts/dev/seed_demo_users.py [http://localhost:8088]

Local dev only. Re-running is safe: an existing account is kept and only (re)verified.
"""
import json, os, sys, urllib.error, urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8088').rstrip('/')
ACCOUNTS = [('demo_client', 'CLIENT'), ('demo_freelancer', 'FREELANCER')]


def call(method, path, body=None, token=None):
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw[:1] in b'{[' else raw)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors='replace')


def main():
    user, pw, demo = os.environ.get('ADMIN_USER'), os.environ.get('ADMIN_PASS'), os.environ.get('DEMO_PASS')
    if not (user and pw and demo):
        sys.exit('set ADMIN_USER, ADMIN_PASS and DEMO_PASS')
    if len(demo) < 8:
        sys.exit('DEMO_PASS must have at least 8 characters')
    status, r = call('POST', '/api/login', {'username': user, 'password': pw})
    if status != 200:
        sys.exit(f'admin login failed: {status}')
    admin = r['token']
    for username, role in ACCOUNTS:
        status, _ = call('POST', '/api/register',
                         {'username': username, 'email': f'{username}@example.test', 'password': demo, 'role': role})
        print(f'{username}: register -> {status}' + (' (already exists?)' if status >= 400 else ''))
        status, _ = call('PUT', f'/api/user/{username}/verify', {'verified': True, 'reason': 'Demo account'}, admin)
        print(f'{username}: verify   -> {status}')
    print('Done. Log in as demo_client / demo_freelancer with the DEMO_PASS you chose.')


main()
