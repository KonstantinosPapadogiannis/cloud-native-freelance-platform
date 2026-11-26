package dit.hua.gr.backend.dto;

/** One row of the chat inbox. lastMessage and lastMessageAt are null while the project has no messages. */
public record ConversationDTO(
        Integer projectId,
        String projectTitle,
        String counterpartUsername,
        String lastMessage,
        String lastMessageAt,
        String lastMessageSender,
        long unreadCount) {
}
