import { formatDate } from '../format';

test('shows the day it is in Greece, whatever zone the browser is in', () => {
  // 23:30 UTC on 31 December is already New Year's Day in Athens.
  expect(formatDate('2026-12-31T23:30:00Z')).toBe('1 Ιανουαρίου 2027');
});
