import { api } from './client';

export type LegalReview = 'pending' | 'reviewed';

export interface PolicySummary {
  slug: string;
  title: string;
  /** Null while only an upcoming version exists. */
  currentVersion: number | null;
  upcomingVersion: number | null;
  upcomingFrom: string | null;
  legalReview: LegalReview;
}

export interface PolicyVersionSummary {
  version: number;
  effectiveFrom: string;
  legalReview: LegalReview;
  changeSummary: string;
  current: boolean;
  upcoming: boolean;
}

export interface PolicyVersion {
  slug: string;
  title: string;
  version: number;
  effectiveFrom: string;
  legalReview: LegalReview;
  changeSummary: string;
  /** Markdown, with one `### <clause id> <title>` heading and a tag comment per clause. */
  body: string;
  upcoming: boolean;
}

const base = '/api/public/policies';
const path = (slug: string) => `${base}/${encodeURIComponent(slug)}`;

export async function getPolicies(): Promise<PolicySummary[]> {
  const { data } = await api.get<PolicySummary[]>(base);
  return data;
}

/** Newest first. */
export async function getPolicyVersions(slug: string): Promise<PolicyVersionSummary[]> {
  const { data } = await api.get<PolicyVersionSummary[]>(`${path(slug)}/versions`);
  return data;
}

export async function getPolicyVersion(slug: string, version: number | string): Promise<PolicyVersion> {
  const { data } = await api.get<PolicyVersion>(`${path(slug)}/versions/${encodeURIComponent(version)}`);
  return data;
}
