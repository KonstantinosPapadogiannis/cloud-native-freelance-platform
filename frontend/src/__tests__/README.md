# Frontend tests

Unit and component tests run on Vitest with Testing Library in a jsdom environment. Most of them sit in `__tests__` folders next to the code they cover; this folder holds the cross-cutting ones, and [integration/](integration/README.md) holds the routing tests.

```bash
cd frontend
npx vitest run                          # everything
npx vitest run src/__tests__/config.test.ts
npm run test:coverage
```

Shared setup is in `src/setupTests.js`, and module mocks are in `src/__mocks__`. Browser tests are separate; see the [frontend guide](../../README.md#browser-tests).
