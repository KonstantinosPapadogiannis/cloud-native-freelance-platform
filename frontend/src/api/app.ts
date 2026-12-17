import { api } from './client';
import type { FreelancerDetail, Page, PortfolioItem } from './types';
import type {
  AdminStats,
  AdminUser,
  AdminUserInput,
  ChatMessage,
  Conversation,
  ClientProfile,
  ClientStats,
  FreelancerStats,
  Application,
  MailQuery,
  MailSummary,
  Notification,
  NotificationSettings,
  PortfolioInput,
  Project,
  ProfileInput,
  ProjectInput,
  MyReport,
  Report,
  ReportStatus,
} from './appTypes';

/** Typed wrappers over the authenticated endpoints. The auth header is added by the `api` client. */

export async function getMyProfile(): Promise<FreelancerDetail> {
  const { data } = await api.get<FreelancerDetail>('/api/me/profile');
  return data;
}

export async function saveMyProfile(input: ProfileInput): Promise<FreelancerDetail> {
  const { data } = await api.put<FreelancerDetail>('/api/me/profile', input);
  return data;
}

export async function uploadAvatar(image: File): Promise<FreelancerDetail> {
  const form = new FormData();
  form.append('image', image);
  const { data } = await api.post<FreelancerDetail>('/api/me/profile/avatar', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

function portfolioForm({ title, description, tags, image }: PortfolioInput): FormData {
  const form = new FormData();
  form.append('title', title);
  form.append('description', description);
  tags.forEach((t) => form.append('tags', t));
  if (image) form.append('image', image);
  return form;
}

const multipart = { headers: { 'Content-Type': 'multipart/form-data' } };

export async function addPortfolioItem(input: PortfolioInput): Promise<PortfolioItem> {
  const { data } = await api.post<PortfolioItem>('/api/me/portfolio', portfolioForm(input), multipart);
  return data;
}

export async function updatePortfolioItem(id: number, input: PortfolioInput): Promise<PortfolioItem> {
  const { data } = await api.put<PortfolioItem>(`/api/me/portfolio/${id}`, portfolioForm(input), multipart);
  return data;
}

export async function deletePortfolioItem(id: number): Promise<void> {
  await api.delete(`/api/me/portfolio/${id}`);
}

export async function getFreelancerStats(): Promise<FreelancerStats> {
  const { data } = await api.get<FreelancerStats>('/api/freelancer/stats');
  return data;
}

export async function getClientStats(): Promise<ClientStats> {
  const { data } = await api.get<ClientStats>('/api/project/client/stats');
  return data;
}

export async function getAvailableProjects(): Promise<Project[]> {
  const { data } = await api.get<Project[]>('/api/project/available');
  return data;
}

export async function getMyWork(): Promise<Project[]> {
  const { data } = await api.get<Project[]>('/api/project/freelancer/my-projects');
  return data;
}

export async function getMyApplications(): Promise<Application[]> {
  const { data } = await api.get<Application[]>('/api/me/applications');
  return data;
}

/** JSON without a CV; multipart with one, reporting how much of the upload has left the browser. */
export async function applyToProject(
  projectId: number,
  coverLetter: string,
  cv?: File | null,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const url = `/api/projects/${projectId}/applications`;
  if (!cv) {
    await api.post(url, { coverLetter });
    return;
  }
  const form = new FormData();
  form.append('coverLetter', coverLetter);
  form.append('cv', cv);
  await api.post(url, form, {
    ...multipart,
    onUploadProgress: (e) => {
      if (e.total) onProgress?.(Math.round((e.loaded * 100) / e.total));
    },
  });
}

export async function completeProject(projectId: number): Promise<void> {
  await api.put(`/api/project/${projectId}/complete`);
}

export async function getNotifications(): Promise<Notification[]> {
  const { data } = await api.get<Notification[]>('/api/notifications');
  return data;
}

export async function getUnreadCount(): Promise<number> {
  const { data } = await api.get<number | { count: number }>('/api/notifications/unread-count');
  return typeof data === 'number' ? data : data.count;
}

export async function markNotificationRead(id: number): Promise<void> {
  await api.put(`/api/notifications/${id}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await api.put('/api/notifications/mark-all-read');
}

// Chat, reviews, reports

export const MESSAGE_PAGE_SIZE = 50;

/** One page of a thread, oldest first. Page 0 holds the newest messages; `total` counts the whole thread. */
export async function getMessages(
  projectId: number,
  freelancer: string,
  page = 0,
): Promise<{ messages: ChatMessage[]; total: number }> {
  const { data, headers } = await api.get<ChatMessage[]>(`/api/chat/${projectId}/messages`, {
    params: { freelancer, page, size: MESSAGE_PAGE_SIZE },
  });
  return { messages: data, total: Number(headers['x-total-count'] ?? data.length) };
}

export async function getConversations(): Promise<Conversation[]> {
  const { data } = await api.get<Conversation[]>('/api/conversations');
  return data;
}

/** One conversation, also before its first message. Without a freelancer the client gets the assignee's. */
export async function getConversation(projectId: number, freelancer?: string): Promise<Conversation> {
  const { data } = await api.get<Conversation>(`/api/chat/${projectId}/conversation`, { params: { freelancer } });
  return data;
}

export async function markChatRead(projectId: number, freelancer: string): Promise<void> {
  await api.post(`/api/chat/${projectId}/read`, undefined, { params: { freelancer } });
}

export async function sendMessage(projectId: number, freelancer: string, content: string): Promise<ChatMessage> {
  const { data } = await api.post<ChatMessage>(`/api/chat/${projectId}/send`, { content }, { params: { freelancer } });
  return data;
}

export async function sendAttachment(
  projectId: number,
  freelancer: string,
  file: File,
  content: string,
): Promise<ChatMessage> {
  const form = new FormData();
  form.append('file', file);
  form.append('content', content);
  const { data } = await api.post<ChatMessage>(`/api/chat/${projectId}/send`, form, {
    ...multipart,
    params: { freelancer },
  });
  return data;
}

/** The bytes of a message's file, from the conversation or from a report; both need the token. */
export async function getAttachment(url: string): Promise<Blob> {
  const { data } = await api.get<Blob>(url, { responseType: 'blob' });
  return data;
}

export async function postReview(projectId: number, rating: number, comment: string): Promise<void> {
  await api.post(`/api/projects/${projectId}/reviews`, { rating, comment });
}

export async function submitReport(projectId: number, reason: string, freelancer?: string): Promise<void> {
  await api.post('/api/report', { projectId, reason, freelancer });
}

/** The reports the signed-in client or freelancer filed, newest first. */
export async function getMyReports(): Promise<MyReport[]> {
  const { data } = await api.get<MyReport[]>('/api/report/mine');
  return data;
}

// Client

export async function getMyProjects(): Promise<Project[]> {
  const { data } = await api.get<Project[]>('/api/project/my-projects');
  return data;
}

export async function createProject(input: ProjectInput): Promise<Project> {
  const { data } = await api.post<Project>('/api/project/post', input);
  return data;
}

export async function uploadProjectImage(id: number, image: File): Promise<Project> {
  const form = new FormData();
  form.append('image', image);
  const { data } = await api.post<Project>(`/api/project/${id}/image`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function removeProjectImage(id: number): Promise<Project> {
  const { data } = await api.delete<Project>(`/api/project/${id}/image`);
  return data;
}

export async function getNotificationSettings(): Promise<NotificationSettings> {
  const { data } = await api.get<NotificationSettings>('/api/me/notification-settings');
  return data;
}

export async function saveNotificationSettings(input: NotificationSettings): Promise<NotificationSettings> {
  const { data } = await api.put<NotificationSettings>('/api/me/notification-settings', input);
  return data;
}

export async function getClientProfile(): Promise<ClientProfile> {
  const { data } = await api.get<ClientProfile>('/api/me/client-profile');
  return data;
}

export async function saveClientName(displayName: string): Promise<ClientProfile> {
  const { data } = await api.put<ClientProfile>('/api/me/client-profile', { displayName });
  return data;
}

export async function uploadClientAvatar(image: File): Promise<ClientProfile> {
  const form = new FormData();
  form.append('image', image);
  const { data } = await api.post<ClientProfile>('/api/me/client-profile/avatar', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function removeClientAvatar(): Promise<ClientProfile> {
  const { data } = await api.delete<ClientProfile>('/api/me/client-profile/avatar');
  return data;
}

export async function updateProject(id: number, input: ProjectInput): Promise<void> {
  await api.put(`/api/project/${id}`, input);
}

export async function deleteProject(id: number): Promise<void> {
  await api.delete(`/api/project/${id}`);
}

export async function getApplicationsToMyProjects(): Promise<Application[]> {
  const { data } = await api.get<Application[]>('/api/me/project-applications');
  return data;
}

export async function decideApplication(id: number, decision: 'approve' | 'reject'): Promise<void> {
  await api.put(`/api/application/${id}/${decision}`);
}

// Admin

export async function getAdminStats(): Promise<AdminStats> {
  const { data } = await api.get<AdminStats>('/api/admin/stats');
  return data;
}

export async function getUsers(): Promise<AdminUser[]> {
  const { data } = await api.get<AdminUser[]>('/api/user/all');
  return data;
}

export async function setUserVerified(username: string, verified: boolean, reason: string): Promise<void> {
  await api.put(`/api/user/${encodeURIComponent(username)}/verify`, { verified, reason });
}

export async function createUser(input: AdminUserInput): Promise<void> {
  await api.post('/api/user', input);
}

export async function updateUser(id: number, input: AdminUserInput): Promise<void> {
  await api.put(`/api/user/${id}`, input);
}

export async function deleteUser(id: number): Promise<void> {
  await api.delete(`/api/user/${id}`);
}

export async function getAllProjects(): Promise<Project[]> {
  const { data } = await api.get<Project[]>('/api/project/allProjects');
  return data;
}

export async function decideProject(id: number, decision: 'approve' | 'deny', reason: string): Promise<void> {
  await api.put(`/api/project/${id}/${decision}`, { reason });
}

export async function getReports(): Promise<Report[]> {
  const { data } = await api.get<Report[]>('/api/report');
  return data;
}

/** The email history, newest first. Admins only. Empty filters are left out of the query. */
export async function getMails({ status, recipient, type, page, size }: MailQuery): Promise<Page<MailSummary>> {
  const { data } = await api.get<Page<MailSummary>>('/api/mail', {
    params: { status: status || undefined, recipient: recipient || undefined, type: type || undefined, page, size },
  });
  return data;
}

/** The conversation of an open report, paged like `getMessages`. Admins only, read only. */
export async function getReportMessages(
  reportId: number,
  page = 0,
): Promise<{ messages: ChatMessage[]; total: number }> {
  const { data, headers } = await api.get<ChatMessage[]>(`/api/report/${reportId}/messages`, {
    params: { page, size: MESSAGE_PAGE_SIZE },
  });
  return { messages: data, total: Number(headers['x-total-count'] ?? data.length) };
}

/** What an admin changes on a report. A field left out, like a blank text, keeps the stored one. */
export interface ReportChanges {
  status?: ReportStatus;
  /** The internal note. */
  adminResponse?: string;
  /** The text the person who filed the report will see. */
  reporterReply?: string;
  /** The reply the new one was written over; the save is refused if the stored one is different by now. */
  previousReply?: string;
}

export async function updateReport(id: number, changes: ReportChanges): Promise<void> {
  await api.put(`/api/report/${id}`, changes);
}

export async function fetchCv(applicationId: number): Promise<Blob> {
  const { data } = await api.get<Blob>(`/api/application/${applicationId}/download-cv`, { responseType: 'blob' });
  return data;
}

/** Hands the browser a file that is already in memory, to be saved under `name`. */
export function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadCv(applicationId: number, fallbackName: string): Promise<void> {
  saveFile(await fetchCv(applicationId), fallbackName);
}
