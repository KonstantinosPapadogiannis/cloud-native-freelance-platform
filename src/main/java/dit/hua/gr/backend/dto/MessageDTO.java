package dit.hua.gr.backend.dto;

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
