/** The messenger opened on one conversation. */
export const conversationPath = (area: 'client' | 'freelancer', projectId: number, freelancer: string) =>
  `/${area}/messages?${new URLSearchParams({ project: String(projectId), freelancer })}`;
