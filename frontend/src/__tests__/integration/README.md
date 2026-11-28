# Integration tests

These tests render several parts of the application together, such as navigation between routes with a real store, while the network stays mocked.

```bash
cd frontend
npx vitest run src/__tests__/integration
```

Journeys against a real backend are covered by the Playwright flows described in the [frontend guide](../../../README.md#browser-tests).
