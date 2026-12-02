package dit.hua.gr.backend.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** A write the assistant proposed; the row is both the confirm card and the action log. */
@Entity
@Table(
        name = "assistant_action",
        indexes = {
            @Index(name = "idx_assistant_action_owner", columnList = "owner_id, created_at desc"),
            @Index(name = "idx_assistant_action_status", columnList = "status, expires_at")
        })
public class AssistantAction {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "owner_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private User owner;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "conversation_id")
    @OnDelete(action = OnDeleteAction.SET_NULL)
    private AssistantConversation conversation;

    @Column(name = "message_seq")
    private Integer messageSeq;

    @Column(nullable = false, length = 80)
    private String tool;

    @Column(nullable = false, length = 160)
    private String title;

    @Column(nullable = false, columnDefinition = "text")
    private String params;

    @Column(nullable = false, columnDefinition = "text")
    private String display;

    @Column(name = "tool_use_id", length = 120)
    private String toolUseId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private AssistantActionStatus status;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "decided_at")
    private Instant decidedAt;

    @Column(name = "result_summary", columnDefinition = "text")
    private String resultSummary;

    @Column(name = "result_entities", nullable = false, columnDefinition = "text")
    private String resultEntities = "[]";

    public UUID getId() {
        return id;
    }

    public void setId(UUID id) {
        this.id = id;
    }

    public User getOwner() {
        return owner;
    }

    public void setOwner(User owner) {
        this.owner = owner;
    }

    public AssistantConversation getConversation() {
        return conversation;
    }

    public void setConversation(AssistantConversation conversation) {
        this.conversation = conversation;
    }

    public Integer getMessageSeq() {
        return messageSeq;
    }

    public void setMessageSeq(Integer messageSeq) {
        this.messageSeq = messageSeq;
    }

    public String getTool() {
        return tool;
    }

    public void setTool(String tool) {
        this.tool = tool;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getParams() {
        return params;
    }

    public void setParams(String params) {
        this.params = params;
    }

    public String getDisplay() {
        return display;
    }

    public void setDisplay(String display) {
        this.display = display;
    }

    public String getToolUseId() {
        return toolUseId;
    }

    public void setToolUseId(String toolUseId) {
        this.toolUseId = toolUseId;
    }

    public AssistantActionStatus getStatus() {
        return status;
    }

    public void setStatus(AssistantActionStatus status) {
        this.status = status;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public void setExpiresAt(Instant expiresAt) {
        this.expiresAt = expiresAt;
    }

    public Instant getDecidedAt() {
        return decidedAt;
    }

    public void setDecidedAt(Instant decidedAt) {
        this.decidedAt = decidedAt;
    }

    public String getResultSummary() {
        return resultSummary;
    }

    public void setResultSummary(String resultSummary) {
        this.resultSummary = resultSummary;
    }

    public String getResultEntities() {
        return resultEntities;
    }

    public void setResultEntities(String resultEntities) {
        this.resultEntities = resultEntities;
    }
}
