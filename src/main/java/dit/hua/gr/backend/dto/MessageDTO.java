package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.util.IsoTime;

public class MessageDTO {
    private Long id;
    private String content;
    private String sender;
    private String timestamp;
    private String readAt;
    private String senderName;
    private AttachmentDTO attachment;

    public MessageDTO(Long id, String content, String sender, String timestamp, String readAt) {
        this.id = id;
        this.content = content;
        this.sender = sender;
        this.timestamp = timestamp;
        this.readAt = readAt;
    }

    public static MessageDTO from(ChatMessage message) {
        MessageDTO dto = new MessageDTO(
                message.getId(),
                message.getContent(),
                message.getSender().getUsername(),
                IsoTime.format(message.getTimestamp()),
                message.getReadAt() == null ? null : IsoTime.format(message.getReadAt()));
        dto.senderName = message.getSender().publicName();
        if (message.getAttachmentKey() != null) {
            dto.attachment = new AttachmentDTO(
                    message.getAttachmentName(), message.getAttachmentType(), message.getAttachmentSize());
        }
        return dto;
    }

    /** The sender's public name; {@code sender} stays the username, which the interface compares against. */
    public String getSenderName() {
        return senderName;
    }

    /** Null for a message without a file. */
    public AttachmentDTO getAttachment() {
        return attachment;
    }

    public Long getId() {
        return id;
    }

    public String getContent() {
        return content;
    }

    public String getSender() {
        return sender;
    }

    public String getTimestamp() {
        return timestamp;
    }

    public String getReadAt() {
        return readAt;
    }
}
