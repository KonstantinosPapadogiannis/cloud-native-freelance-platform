package dit.hua.gr.backend.model;

import jakarta.persistence.*;
import org.springframework.data.domain.Persistable;

import java.time.Instant;
import java.util.UUID;

/**
 * One sign-in. The JWT carries the id in its {@code sid} claim; the server stops accepting the token once the row
 * is revoked, past {@code expiresAt} or idle for longer than the configured timeout.
 */
@Entity
@Table(name = "auth_sessions")
public class AuthSession implements Persistable<UUID> {

    @Id
    private UUID id;

    /** A plain column, so the per-request check never loads the user through this row. */
    @Column(name = "user_id", nullable = false)
    private Integer userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private SessionMethod method;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "last_activity_at", nullable = false)
    private Instant lastActivityAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    @Transient
    private boolean isNew = true;

    protected AuthSession() {
    }

    public AuthSession(UUID id, Integer userId, SessionMethod method, Instant createdAt, Instant expiresAt) {
        this(id, userId, method, createdAt, createdAt, expiresAt);
    }

    /** A session that opens now for a person who proved who they are at {@code createdAt}. */
    public AuthSession(UUID id, Integer userId, SessionMethod method, Instant createdAt, Instant openedAt,
                       Instant expiresAt) {
        this.id = id;
        this.userId = userId;
        this.method = method;
        this.createdAt = createdAt;
        this.lastActivityAt = openedAt;
        this.expiresAt = expiresAt;
    }

    @PostLoad
    @PostPersist
    void markNotNew() {
        isNew = false;
    }

    @Override
    public boolean isNew() {
        return isNew;
    }

    @Override
    public UUID getId() {
        return id;
    }

    public Integer getUserId() {
        return userId;
    }

    public SessionMethod getMethod() {
        return method;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getLastActivityAt() {
        return lastActivityAt;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public Instant getRevokedAt() {
        return revokedAt;
    }
}
