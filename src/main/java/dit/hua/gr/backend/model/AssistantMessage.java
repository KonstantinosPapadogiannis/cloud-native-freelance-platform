package dit.hua.gr.backend.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** One stored item of a conversation, ordered by {@code seq}. */
@Entity
@Table(name = "assistant_message",
        uniqueConstraints = @UniqueConstraint(columnNames = {"conversation_id", "seq"}))
public class AssistantMessage {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "conversation_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private AssistantConversation conversation;

    @Column(nullable = false)
    private int seq;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private AssistantMessageKind kind;

    @Column(nullable = false, columnDefinition = "text")
    private String content = "";

    @Column(nullable = false, columnDefinition = "text")
    private String tools = "[]";

    @Column(name = "action_id")
    private UUID actionId;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public AssistantConversation getConversation() {
        return conversation;
    }

    public void setConversation(AssistantConversation conversation) {
        this.conversation = conversation;
    }

    public int getSeq() {
        return seq;
    }

    public void setSeq(int seq) {
        this.seq = seq;
    }

    public AssistantMessageKind getKind() {
        return kind;
    }

    public void setKind(AssistantMessageKind kind) {
        this.kind = kind;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public String getTools() {
        return tools;
    }

    public void setTools(String tools) {
        this.tools = tools;
    }

    public UUID getActionId() {
        return actionId;
    }

    public void setActionId(UUID actionId) {
        this.actionId = actionId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
