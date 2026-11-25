/** Shapes returned by the authenticated API. Mirrors the backend DTO records. */

export type Role = 'ADMIN' | 'CLIENT' | 'FREELANCER';
export type ProjectStatus = 'PENDING' | 'APPROVED' | 'DENIED' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED';
export type ApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ProfileInput {
  displayName: string;
  title: string;
  city: string;
  hourlyRate: number | null;
  bio: string;
  skills: string[];
  categories: string[];
}

export interface PortfolioInput {
  title: string;
  description: string;
  tags: string[];
  image?: File | null;
}

export interface Notification {
  id: number;
  type: string;
  params: Record<string, string>;
  timestamp: string;
  read: boolean;
}

export interface FreelancerStats {
  activeProjects: number;
  completedProjects: number;
  pendingApplications: number;
  acceptedApplications: number;
  rejectedApplications: number;
  successRate: number;
  totalEarnings: number;
  averageRating: number | null;
  reviewCount: number;
}

export interface ClientStats {
  activeProjects: number;
  completedProjects: number;
  pendingApplications: number;
}

export interface Project {
  id: number;
  title: string;
  description: string | null;
  budget: number | null;
  deadline: string | null;
  /** `/available` returns camelCase; the other project lists return `client_username`. */
  clientUsername?: string;
  client_username?: string;
  projectStatus: ProjectStatus;
  posted_at?: string | null;
}

export interface ProjectInput {
  title: string;
  description: string;
  budget: number;
  deadline: string;
}

export interface Application {
  id: number;
  projectTitle: string;
  project_id: number;
  cover_letter: string | null;
  applicationStatus: ApplicationStatus;
  freelancer: string;
  created_at: string | null;
  cvFilePath: string | null;
}
