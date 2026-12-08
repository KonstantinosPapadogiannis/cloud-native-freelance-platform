/** Shapes returned by the authenticated API. Mirrors the backend DTO records. */

export type Role = 'ADMIN' | 'CLIENT' | 'FREELANCER';
export type ProjectStatus = 'PENDING' | 'APPROVED' | 'DENIED' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED';
export type ApplicationStatus = 'WAITING' | 'APPROVED' | 'REJECTED';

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
  /** 0..1, null until an application has been decided. */
  successRate: number | null;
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
  /** The client's public name and photo. */
  clientName?: string;
  clientAvatarUrl?: string | null;
  projectStatus: ProjectStatus;
  posted_at?: string | null;
  /** Optional cover image, a relative `/api/public/media/...` path. */
  imageUrl?: string | null;
  /** The admin's note on the decision; only the owner's own list carries it. */
  statusReason?: string | null;
}

/** The signed-in client's own profile. */
export interface ClientProfile {
  username: string;
  email: string;
  avatarUrl: string | null;
  /** Null until the client chooses one; the username is shown instead. */
  displayName?: string | null;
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
  projectStatus: ProjectStatus;
  cover_letter: string | null;
  applicationStatus: ApplicationStatus;
  freelancer: string;
  freelancerName?: string;
  freelancerAvatarUrl?: string | null;
  created_at: string | null;
  cvFilePath: string | null;
}

export interface ChatAttachment {
  name: string;
  type: string;
  size: number;
}

export interface ChatMessage {
  id: number;
  content: string;
  sender: string;
  timestamp: string;
  /** ISO time the recipient read it; null while unread. */
  readAt: string | null;
  attachment?: ChatAttachment | null;
  /** Client-only: shown optimistically until the server confirms. */
  pending?: boolean;
}

/** Why the reader cannot send in a conversation. */
export type ChatBlock = 'AWAITING_CLIENT' | 'APPLICATION_REJECTED' | 'PROJECT_CLOSED' | 'NOT_ASSIGNED';

/** One conversation, identified by the project and the freelancer. */
export interface Conversation {
  projectId: number;
  projectTitle: string;
  projectStatus: ProjectStatus;
  freelancerUsername: string;
  counterpartUsername: string;
  counterpartName?: string;
  counterpartAvatarUrl?: string | null;
  lastMessage: string | null;
  lastMessageAt: string | null;
  lastMessageSender: string | null;
  /** Name of the last message's file; its text may be empty. */
  lastAttachmentName?: string | null;
  unreadCount: number;
  canSend: boolean;
  sendBlock: ChatBlock | null;
}

export interface Review {
  id: number;
  projectId: number;
  projectTitle: string;
  authorUsername: string;
  authorName: string;
  targetUsername: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

export type ReportStatus = 'PENDING' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';

export interface NotificationSettings {
  chatEmail: boolean;
}

export type MailType =
  | 'VERIFICATION'
  | 'PASSWORD_RESET'
  | 'PROJECT_NOTIFICATION'
  | 'APPLICATION_NOTIFICATION'
  | 'SECURITY_NOTIFICATION'
  | 'CHAT_UNREAD';

/** One row of the admin's email history. The text is never sent, since it may carry a link. */
export interface MailSummary {
  id: number;
  recipient: string;
  subject: string;
  mailType: MailType;
  sentAt: string;
  sent: boolean;
}

/** Filters and page of the email history. Empty strings mean "no filter"; `page` counts from 0. */
export interface MailQuery {
  status: '' | 'sent' | 'failed';
  recipient: string;
  type: '' | MailType;
  page: number;
  size: number;
}

export interface Report {
  id: number;
  projectId: number;
  projectTitle: string;
  reporterUsername: string;
  description: string;
  status: ReportStatus;
  createdAt: string;
  /** An internal note: only admins ever see it. */
  adminResponse: string | null;
  /** The only text the reporter sees, shown to them on their own reports page. */
  reporterReply: string | null;
  /** When the first reply was written. Never changes. */
  reporterReplyAt: string | null;
  /** When the reply was last corrected; null until the first correction. */
  reporterReplyUpdatedAt: string | null;
  /** Whose conversation an admin may read through this report; null when there is none or the report is closed. */
  conversationFreelancer: string | null;
}

/** A report as its reporter sees it: no internal note, no names of other people. */
export interface MyReport {
  id: number;
  projectId: number | null;
  projectTitle: string;
  reason: string;
  status: ReportStatus;
  createdAt: string;
  reporterReply: string | null;
  reporterReplyAt: string | null;
  reporterReplyUpdatedAt: string | null;
}

export interface AdminUser {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  email: string;
  role: Role;
  verified: boolean;
}

/** What an admin sends to create or edit an account. A null password keeps the current one. */
export interface AdminUserInput {
  username: string;
  email: string;
  password: string | null;
  role: Role;
}

export interface AdminStats {
  totalUsers: number;
  clients: number;
  freelancers: number;
  admins: number;
  pendingUsers: number;
  totalProjects: number;
  projectsByStatus: Record<string, number>;
  reportsByStatus: Record<string, number>;
  openReports: number;
  reviews: number;
}
