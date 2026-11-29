# Frontend

The ErgoHub web application: React 19, TypeScript and JavaScript, built with Vite. State is held in Redux Toolkit, routing in React Router, and the interface uses Tailwind CSS 4 with Radix UI primitives. The interface text is in Greek.

## Requirements

Node.js 22 and a running backend.

## Commands

```bash
npm ci
npm run dev          # development server
npm run build        # production build in dist/
npm run typecheck
npm run lint
npm test             # Vitest in watch mode
npx vitest run       # single run
npm run test:coverage
```

## Backend connection

The development server proxies requests, so no CORS setup is needed.

| Variable | Default | Target of |
|---|---|---|
| `API_PROXY_TARGET` | `http://localhost:8088` | `/api`, including the chat WebSocket |
| `ASSISTANT_PROXY_TARGET` | `http://localhost:8090` | `/assistant` |

## Structure

```text
src/
  api/          typed API client
  components/   public, signed-in, assistant and base UI components
  hooks/        data loading, chat socket and unread counters
  i18n/         Greek interface text and error messages
  layouts/      public and role-specific shells
  pages/        public, client, freelancer and administrator screens
  services/     authentication
  store/        Redux slices
  styles/       global styles and theme tokens
e2e/            Playwright suites
```

The theme can be light, dark or follow the system; the choice is stored in the browser.

## Browser tests

Install the browsers once with `npx playwright install`. Playwright starts its own development server on port 5174.

| Projects | Checks | Needs |
|---|---|---|
| `flows`, `flows-mobile` | Complete user journeys | A running stack and an administrator account |
| `visual` | The landing page against reference screenshots | Nothing else |
| `a11y`, `a11y-mobile` | axe accessibility rules and keyboard use | Signed-in screens need an account |
| `responsive*` | Layout from 320 to 1920 pixels wide, several browsers | Signed-in screens need an account |
| `preview-desktop`, `preview-mobile` | Screen previews | Nothing else |

```bash
npx playwright test --project=visual

E2E_BASE_URL=http://localhost:3000 E2E_ADMIN_USER=admin E2E_ADMIN_PASS='your-password' \
  npx playwright test --project=flows
```

`E2E_BASE_URL` defaults to `http://localhost:3010`, so set it to match your stack. The flow tests create accounts and data on that stack; do not point them at a system whose data you care about. Tests that call the language model run only with `E2E_ASSISTANT=1`.

The provider sign-in flows need a stand-in for GitHub and run only with `E2E_FAKE_OAUTH=1`. From the repository root, add the override to your stack, run them, and then recreate the backend without it:

```bash
docker compose -f docker/docker-compose.yml -f docker/docker-compose.e2e-oauth.yml up -d backend fake-oauth
cd frontend && E2E_FAKE_OAUTH=1 E2E_BASE_URL=http://localhost:3000 E2E_ADMIN_USER=admin E2E_ADMIN_PASS='your-password' \
  npx playwright test oauth --project=flows --project=flows-mobile
```
