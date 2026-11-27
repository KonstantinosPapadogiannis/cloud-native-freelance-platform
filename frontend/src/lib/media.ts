/** Backend media paths are relative (`/api/public/media/...`); prefix the API origin when one is configured. */
export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  // object URLs of a file the user just picked are already absolute
  if (path.startsWith('blob:')) return path;
  return `${import.meta.env.VITE_API_URL ?? ''}${path}`;
}

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const CV_ACCEPT = '.pdf,.docx,.jpg,.jpeg,.png';
export const MAX_CV_BYTES = 5 * 1024 * 1024;

/** Mirrors the backend rules for a CV, which are decided by the file name. */
export function cvProblem(file: File): 'type' | 'size' | null {
  const name = file.name.toLowerCase();
  if (!CV_ACCEPT.split(',').some((extension) => name.endsWith(extension))) return 'type';
  if (file.size > MAX_CV_BYTES) return 'size';
  return null;
}

/** Mirrors the backend rules so a bad file is refused before any request is sent. */
export function imageProblem(file: File): 'type' | 'size' | null {
  if (!IMAGE_ACCEPT.split(',').includes(file.type)) return 'type';
  if (file.size > MAX_IMAGE_BYTES) return 'size';
  return null;
}
