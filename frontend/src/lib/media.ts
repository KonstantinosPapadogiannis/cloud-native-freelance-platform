/** Backend media paths are relative (`/api/public/media/...`); prefix the API origin when one is configured. */
export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${import.meta.env.VITE_API_URL ?? ''}${path}`;
}
