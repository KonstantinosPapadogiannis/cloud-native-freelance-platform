package dit.hua.gr.backend.model;

import jakarta.persistence.*;
import java.time.Instant;

/** A provider account that signs in to a user. */
@Entity
@Table(
        name = "external_identities",
        uniqueConstraints = {
            @UniqueConstraint(
                    name = "external_identities_subject_key",
                    columnNames = {"provider", "subject"}),
            @UniqueConstraint(
                    name = "external_identities_user_provider_key",
                    columnNames = {"user_id", "provider"})
        })
public class ExternalIdentity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Integer userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private SessionMethod provider;

    /** The provider's permanent identifier of the account. */
    @Column(nullable = false)
    private String subject;

    /** The address the provider reported when the identity was added; shown to the user, never matched on. */
    private String email;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "last_used_at")
    private Instant lastUsedAt;

    protected ExternalIdentity() {}

    public ExternalIdentity(Integer userId, SessionMethod provider, String subject, String email, Instant createdAt) {
        this.userId = userId;
        this.provider = provider;
        this.subject = subject;
        this.email = email;
        this.createdAt = createdAt;
    }

    public void markUsed(Instant at) {
        this.lastUsedAt = at;
    }

    public Long getId() {
        return id;
    }

    public Integer getUserId() {
        return userId;
    }

    public SessionMethod getProvider() {
        return provider;
    }

    public String getSubject() {
        return subject;
    }

    public String getEmail() {
        return email;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getLastUsedAt() {
        return lastUsedAt;
    }
}
