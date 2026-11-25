import { api } from './client';
import type {
  Category,
  FreelancerCard,
  FreelancerDetail,
  FreelancerQuery,
  Page,
  PortfolioItem,
  PublicProject,
  PublicStats,
} from './types';

const base = '/api/public';

/** Drops empty values so the backend never receives `q=` or `page=undefined`. */
function clean(params: object): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    out[k] = typeof v === 'string' ? v.trim() : (v as number);
  }
  return out;
}

export async function getFreelancers(query: FreelancerQuery = {}): Promise<Page<FreelancerCard>> {
  const { data } = await api.get<Page<FreelancerCard>>(`${base}/freelancers`, { params: clean(query) });
  return data;
}

export async function getFreelancer(username: string): Promise<FreelancerDetail> {
  const { data } = await api.get<FreelancerDetail>(`${base}/freelancers/${encodeURIComponent(username)}`);
  return data;
}

export async function getRecentPortfolio(size = 4): Promise<PortfolioItem[]> {
  const { data } = await api.get<PortfolioItem[]>(`${base}/portfolio/recent`, { params: { size } });
  return data;
}

export async function getCategories(): Promise<Category[]> {
  const { data } = await api.get<Category[]>(`${base}/categories`);
  return data;
}

export async function getPublicStats(): Promise<PublicStats> {
  const { data } = await api.get<PublicStats>(`${base}/stats`);
  return data;
}

export async function getPublicProjects(page = 0, size = 12): Promise<Page<PublicProject>> {
  const { data } = await api.get<Page<PublicProject>>(`${base}/projects`, { params: { page, size } });
  return data;
}

/** Backend media paths are relative (`/api/public/media/...`); prefix the API origin when one is configured. */
export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${import.meta.env.VITE_API_URL ?? ''}${path}`;
}

export { clean as cleanParams };
