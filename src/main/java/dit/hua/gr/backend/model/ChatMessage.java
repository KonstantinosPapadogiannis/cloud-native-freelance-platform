package dit.hua.gr.backend.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "chat_messages")
public class ChatMessage {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "project_id", nullable = false)
    private Project project;

    /** The freelancer side of the conversation: the assignee, or an applicant not yet hired. */
    @ManyToOne
    @JoinColumn(name = "freelancer_id", nullable = false)
    private User freelancer;

    @ManyToOne
    @JoinColumn(name = "sender_id", nullable = false)
    private User sender;

    @Column(nullable = false, length = 2000)
    private String content;

    @Column(nullable = false)
    private LocalDateTime timestamp;

    /** When the recipient opened the message; null while unread. */
    @Column(name = "read_at")
    private LocalDateTime readAt;

    /** Object key of the attached file; the four attachment columns are set together or not at all. */
    @Column(name = "attachment_key", length = 200)
    private String attachmentKey;

    @Column(name = "attachment_name", length = 120)
    private String attachmentName;

    @Column(name = "attachment_type", length = 100)
    private String attachmentType;

    @Column(name = "attachment_size")
    private Long attachmentSize;

    /** When the unread-email job dealt with the message, whether or not an email went out. */
    @Column(name = "email_handled_at")
    private LocalDateTime emailHandledAt;

    @Column(name = "email_sent", nullable = false)
    private boolean emailSent = false;

    @Column(name = "email_attempts", nullable = false)
    private int emailAttempts = 0;

    /** Until when the job leaves this conversation alone: an email is being sent, or a failed one waits. */
    @Column(name = "email_next_attempt_at")
    private LocalDateTime emailNextAttemptAt;

    public ChatMessage() {
        this.timestamp = LocalDateTime.now();
    }

    public int getEmailAttempts() {
        return emailAttempts;
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Project getProject() {
        return project;
    }

    public void setProject(Project project) {
        this.project = project;
    }

    public User getFreelancer() {
        return freelancer;
    }

    public void setFreelancer(User freelancer) {
        this.freelancer = freelancer;
    }

    public User getSender() {
        return sender;
    }

    public void setSender(User sender) {
        this.sender = sender;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public LocalDateTime getTimestamp() {
        return timestamp;
    }

    public void setTimestamp(LocalDateTime timestamp) {
        this.timestamp = timestamp;
    }

    public LocalDateTime getReadAt() {
        return readAt;
    }

    public void setReadAt(LocalDateTime readAt) {
        this.readAt = readAt;
    }

    public void attach(String key, String name, String type, long size) {
        this.attachmentKey = key;
        this.attachmentName = name;
        this.attachmentType = type;
        this.attachmentSize = size;
    }

    public String getAttachmentKey() {
        return attachmentKey;
    }

    public String getAttachmentName() {
        return attachmentName;
    }

    public String getAttachmentType() {
        return attachmentType;
    }

    public Long getAttachmentSize() {
        return attachmentSize;
    }
}
