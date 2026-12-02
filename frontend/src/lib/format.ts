/** 4.5 becomes «4,5», the Greek decimal comma. */
export function formatRating(rating: number): string {
  return rating.toFixed(1).replace('.', ',');
}

/** Dates and times are shown as in Greece, whatever zone the browser is in. */
export const TIME_ZONE = 'Europe/Athens';

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('el-GR', { timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' });
}

/** Short date and time, for messages read outside the day-by-day chat view. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('el-GR', {
        timeZone: TIME_ZONE,
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
}

export function formatEuro(amount: number | null | undefined): string {
  if (amount == null) return '';
  return amount.toLocaleString('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

/** "πριν από 2 ώρες"; anything under a minute reads as "now". */
export function relativeDate(iso: string, now = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat('el', { numeric: 'auto' });
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  }
  return rtf.format(0, 'second');
}
