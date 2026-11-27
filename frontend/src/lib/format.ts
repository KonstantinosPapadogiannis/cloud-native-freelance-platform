/** 4.5 becomes «4,5», the Greek decimal comma. */
export function formatRating(rating: number): string {
  return rating.toFixed(1).replace('.', ',');
}

/** Dates and times are shown as in Greece, whatever zone the browser is in. */
export const TIME_ZONE = 'Europe/Athens';

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('el-GR', { timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' });
}

export function formatEuro(amount: number | null | undefined): string {
  if (amount == null) return '';
  return amount.toLocaleString('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
}
