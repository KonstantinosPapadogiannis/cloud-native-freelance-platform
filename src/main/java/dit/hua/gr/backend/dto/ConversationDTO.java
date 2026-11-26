package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.ProjectStatus;

/** One row of the chat inbox. lastMessage and lastMessageAt are null while the project has no messages. */
public record ConversationDTO(
        Integer projectId,
        String projectTitle,
        ProjectStatus projectStatus,
        String counterpartUsername,
        String lastMessage,
        String lastMessageAt,
        String lastMessageSender,
        long unreadCount) {
}
