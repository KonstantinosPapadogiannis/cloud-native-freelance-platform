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

export type CvKind = 'pdf' | 'docx' | 'image';

export const fileExtension = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? '';

export function cvKind(name: string): CvKind | null {
  const extension = fileExtension(name);
  if (extension === 'pdf' || extension === 'docx') return extension;
  return ['jpg', 'jpeg', 'png'].includes(extension) ? 'image' : null;
}

/** The server keeps no original name, so a stored CV is called after its freelancer, with the uploaded extension. */
export function cvFileName({ freelancer, cvFilePath }: { freelancer: string; cvFilePath: string }): string {
  const extension = fileExtension(cvFilePath);
  return extension ? `cv-${freelancer}.${extension}` : `cv-${freelancer}`;
}

export function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('el-GR', { maximumFractionDigits: 1 })} MB`;
}

/** Mirrors the backend rules so a bad file is refused before any request is sent. */
export function imageProblem(file: File): 'type' | 'size' | null {
  if (!IMAGE_ACCEPT.split(',').includes(file.type)) return 'type';
  if (file.size > MAX_IMAGE_BYTES) return 'size';
  return null;
}
