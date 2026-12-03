/** The messenger opened on one conversation. */
export const conversationPath = (area: 'client' | 'freelancer', projectId: number, freelancer: string) =>
  `/${area}/messages?${new URLSearchParams({ project: String(projectId), freelancer })}`;

export const chatAttachmentUrl = (projectId: number, freelancer: string, messageId: number) =>
  `/api/chat/${projectId}/attachments/${messageId}?${new URLSearchParams({ freelancer })}`;

export const reportAttachmentUrl = (reportId: number, messageId: number) =>
  `/api/report/${reportId}/attachments/${messageId}`;
