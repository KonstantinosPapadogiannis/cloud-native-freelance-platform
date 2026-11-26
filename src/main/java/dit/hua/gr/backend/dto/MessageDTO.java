package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.util.IsoTime;

public class MessageDTO {
    private Long id;
    private String content;
    private String sender;
    private String timestamp;
    private String readAt;

    public MessageDTO(Long id, String content, String sender, String timestamp, String readAt) {
        this.id = id;
        this.content = content;
        this.sender = sender;
        this.timestamp = timestamp;
        this.readAt = readAt;
    }

    public static MessageDTO from(ChatMessage message) {
        return new MessageDTO(
                message.getId(),
                message.getContent(),
                message.getSender().getUsername(),
                IsoTime.format(message.getTimestamp()),
                message.getReadAt() == null ? null : IsoTime.format(message.getReadAt()));
    }

    // Getters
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
