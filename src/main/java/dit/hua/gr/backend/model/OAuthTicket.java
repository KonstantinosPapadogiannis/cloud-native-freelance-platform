package dit.hua.gr.backend.model;

import jakarta.persistence.*;
import java.time.Instant;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.domain.Persistable;

/** What a provider answered, held for the browser under a one-time code. Only the code's hash is kept. */
@Entity
@Table(name = "oauth_tickets")
public class OAuthTicket implements Persistable<String> {

    public enum Kind {
        /** Opens a session for a known account. */
        SIGN_IN,
        /** An unknown identity that has not reached the sign-up form yet. */
        SIGN_UP,
        /** The same, while the user fills in the form. */
        SIGN_UP_FORM
    }

    @Id
    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "code_hash", length = 64)
    private String codeHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private Kind kind;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private SessionMethod provider;

    @Column(nullable = false)
    private String subject;

    @Column(name = "user_id")
    private Integer userId;

    /** The account's session version when the ticket was issued; a password reset in between cancels it. */
    @Column(name = "token_version")
    private Integer tokenVersion;

    private String email;

    @Column(name = "email_verified", nullable = false)
    private boolean emailVerified;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Transient
    private boolean isNew = true;

    protected OAuthTicket() {}

    private OAuthTicket(String codeHash, Kind kind, SessionMethod provider, String subject, Instant expiresAt) {
        this.codeHash = codeHash;
        this.kind = kind;
        this.provider = provider;
        this.subject = subject;
        this.expiresAt = expiresAt;
    }

    public static OAuthTicket signIn(
            String codeHash, SessionMethod provider, String subject, User user, Instant expiresAt) {
        OAuthTicket ticket = new OAuthTicket(codeHash, Kind.SIGN_IN, provider, subject, expiresAt);
        ticket.userId = user.getId();
        ticket.tokenVersion = user.getTokenVersion();
        return ticket;
    }

    public static OAuthTicket signUp(
            String codeHash,
            SessionMethod provider,
            String subject,
            String email,
            boolean emailVerified,
            Instant expiresAt) {
        OAuthTicket ticket = new OAuthTicket(codeHash, Kind.SIGN_UP, provider, subject, expiresAt);
        ticket.email = email;
        ticket.emailVerified = emailVerified;
        return ticket;
    }

    /** The same sign-up under a new code, for the time it takes to fill in the form. */
    public OAuthTicket toForm(String newCodeHash, Instant newExpiresAt) {
        OAuthTicket ticket = new OAuthTicket(newCodeHash, Kind.SIGN_UP_FORM, provider, subject, newExpiresAt);
        ticket.email = email;
        ticket.emailVerified = emailVerified;
        return ticket;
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
        return codeHash;
    }

    public Kind getKind() {
        return kind;
    }

    public SessionMethod getProvider() {
        return provider;
    }

    public String getSubject() {
        return subject;
    }

    public Integer getUserId() {
        return userId;
    }

    public Integer getTokenVersion() {
        return tokenVersion;
    }

    public String getEmail() {
        return email;
    }

    public boolean isEmailVerified() {
        return emailVerified;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }
}
