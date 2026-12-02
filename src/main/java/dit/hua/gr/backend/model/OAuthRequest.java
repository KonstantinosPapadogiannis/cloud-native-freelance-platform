package dit.hua.gr.backend.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.domain.Persistable;

/** A trip to a provider that has not returned yet. Single use; only hashes of the state and the cookie are kept. */
@Entity
@Table(name = "oauth_requests")
public class OAuthRequest implements Persistable<String> {

    @Id
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "state_hash", length = 64)
    private String stateHash;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "browser_hash", nullable = false, length = 64)
    private String browserHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private SessionMethod provider;

    @Column(name = "code_verifier", nullable = false, length = 128)
    private String codeVerifier;

    @Column(nullable = false, length = 64)
    private String nonce;

    /** Set only when the trip links a provider to this signed-in account. */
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

    protected OAuthRequest() {}

    public OAuthRequest(
            String stateHash,
            String browserHash,
            SessionMethod provider,
            String codeVerifier,
            String nonce,
            Instant expiresAt) {
        this.stateHash = stateHash;
        this.browserHash = browserHash;
        this.provider = provider;
        this.codeVerifier = codeVerifier;
        this.nonce = nonce;
        this.expiresAt = expiresAt;
    }

    /** Makes this a linking trip, valid only while the session and token version it started under are. */
    public void linkTo(int userId, UUID sessionId, int tokenVersion) {
        this.userId = userId;
        this.sessionId = sessionId;
        this.tokenVersion = tokenVersion;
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
    public String getId() {
        return stateHash;
    }

    public String getBrowserHash() {
        return browserHash;
    }

    public SessionMethod getProvider() {
        return provider;
    }

    public String getCodeVerifier() {
        return codeVerifier;
    }

    public String getNonce() {
        return nonce;
    }

    public boolean isLinking() {
        return userId != null;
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
