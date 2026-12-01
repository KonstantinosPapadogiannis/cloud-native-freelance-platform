import { formatDate, relativeDate } from '../format';

test('shows the day it is in Greece, whatever zone the browser is in', () => {
  // 23:30 UTC on 31 December is already New Year's Day in Athens.
  expect(formatDate('2026-12-31T23:30:00Z')).toBe('1 Ιανουαρίου 2027');
});

test('relative dates use the largest whole unit and read under a minute as now', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const rtf = new Intl.RelativeTimeFormat('el', { numeric: 'auto' });
  expect(relativeDate('2026-12-01T10:00:00Z', now)).toBe(rtf.format(-2, 'hour'));
  expect(relativeDate('2026-11-30T12:00:00Z', now)).toBe(rtf.format(-1, 'day'));
  expect(relativeDate('2026-12-01T11:59:30Z', now)).toBe(rtf.format(0, 'second'));
});
