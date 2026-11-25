/** Origin of the backend API. Empty VITE_API_URL means "same origin as the page". */
export function apiOrigin(): string {
  return import.meta.env.VITE_API_URL || window.location.origin;
}
