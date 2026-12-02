package dit.hua.gr.backend.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.domain.Persistable;

/** A passkey ceremony that has not finished yet. Single use; only the hash of the browser's ticket is kept. */
@Entity
@Table(name = "webauthn_challenges")
public class WebauthnChallenge implements Persistable<String> {

    public enum Purpose {
        REGISTRATION,
        SIGN_IN
    }

    @Id
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(length = 64)
    private String id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Purpose purpose;

    @Column(nullable = false, length = 128)
    private String challenge;

    /** This and the next two are set for registrations, which belong to a signed-in user. */
    @Column(name = "user_id")
    private Integer userId;

    @Column(name = "session_id")
    private UUID sessionId;

    @Column(name = "token_version")
    private Integer tokenVersion;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Transient
    private boolean isNew = true;

    protected WebauthnChallenge() {}

    public WebauthnChallenge(
            String id,
            Purpose purpose,
            String challenge,
            Integer userId,
            UUID sessionId,
            Integer tokenVersion,
            Instant expiresAt) {
        this.id = id;
        this.purpose = purpose;
        this.challenge = challenge;
        this.userId = userId;
        this.sessionId = sessionId;
        this.tokenVersion = tokenVersion;
        this.expiresAt = expiresAt;
    }

    @PostLoad
    @PostPersist
    void markNotNew() {
        isNew = false;
    }

    @Override
    public String getId() {
        return id;
    }

    @Override
    public boolean isNew() {
        return isNew;
    }

    public Purpose getPurpose() {
        return purpose;
    }

    public String getChallenge() {
        return challenge;
    }

    public Integer getUserId() {
        return userId;
    }

    public UUID getSessionId() {
        return sessionId;
    }

    public Integer getTokenVersion() {
        return tokenVersion;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }
}
