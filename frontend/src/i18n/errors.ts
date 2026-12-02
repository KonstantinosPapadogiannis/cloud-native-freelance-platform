import { el } from './el';

export interface ErrorInput {
  code?: string | null;
  status?: number | null;
  network?: boolean;
}

const byStatus: Record<number, string> = el.errors.byStatus;
const byCode: Record<string, string> = el.errors.byCode;

/** Picks the Greek message for a failed request: network, then known code, then status, then fallback. */
export function errorMessage({ code, status, network }: ErrorInput): string {
  if (network) return el.errors.network;
  if (code && Object.hasOwn(byCode, code)) return byCode[code];
  if (status != null) {
    if (status >= 500) return el.errors.byStatus[500];
    if (Object.hasOwn(byStatus, status)) return byStatus[status];
  }
  return el.errors.unknown;
}

/** The text of whatever a `catch` caught: API calls reject with an ApiError that already carries a Greek message. */
export function thrownMessage(thrown: unknown): string {
  return thrown instanceof Error && thrown.message ? thrown.message : el.errors.unknown;
}
