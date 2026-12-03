package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.service.ChatBlock;

/**
 * One conversation, identified by projectId and freelancerUsername. lastMessage and lastMessageAt are null
 * while it has no messages, lastAttachmentName also when the last one has no file; sendBlock is null while the
 * reader may send.
 */
public record ConversationDTO(
        Integer projectId,
        String projectTitle,
        ProjectStatus projectStatus,
        String freelancerUsername,
        String counterpartUsername,
        String lastMessage,
        String lastMessageAt,
        String lastMessageSender,
        long unreadCount,
        boolean canSend,
        ChatBlock sendBlock,
        String counterpartName,
        String counterpartAvatarUrl,
        String lastAttachmentName) {}
