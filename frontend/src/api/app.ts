import { api } from './client';
import type { FreelancerDetail, PortfolioItem } from './types';
import type {
  ClientStats,
  FreelancerStats,
  Application,
  Notification,
  PortfolioInput,
  Project,
  ProfileInput,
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

export async function getMyPortfolio(): Promise<PortfolioItem[]> {
  const { data } = await api.get<PortfolioItem[]>('/api/me/portfolio');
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

export async function applyToProject(projectId: number, coverLetter: string): Promise<void> {
  await api.post(`/api/projects/${projectId}/applications`, { coverLetter });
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
