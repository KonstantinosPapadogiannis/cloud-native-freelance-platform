package dit.hua.gr.backend.policy;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "policy_version", uniqueConstraints = @UniqueConstraint(columnNames = {"document_id", "version"}))
public class PolicyVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false, fetch = FetchType.LAZY)
    @JoinColumn(name = "document_id", nullable = false)
    private PolicyDocument document;

    @Column(nullable = false)
    private int version;

    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    @Column(name = "legal_review", nullable = false, columnDefinition = "text")
    private String legalReview;

    @Column(name = "change_summary", nullable = false, columnDefinition = "text")
    private String changeSummary;

    @Column(nullable = false, columnDefinition = "text")
    private String body;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(nullable = false, length = 64)
    private String sha256;

    @Column(name = "loaded_at", nullable = false)
    private Instant loadedAt;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "policy_version_audience", joinColumns = @JoinColumn(name = "version_id"))
    @Column(name = "audience", nullable = false)
    private Set<String> audiences = new HashSet<>();

    protected PolicyVersion() {}

    public PolicyVersion(
            PolicyDocument document,
            int version,
            LocalDate effectiveFrom,
            String legalReview,
            String changeSummary,
            String body,
            String sha256,
            Instant loadedAt,
            Set<String> audiences) {
        this.document = document;
        this.version = version;
        this.effectiveFrom = effectiveFrom;
        this.legalReview = legalReview;
        this.changeSummary = changeSummary;
        this.body = body;
        this.sha256 = sha256;
        this.loadedAt = loadedAt;
        this.audiences = new HashSet<>(audiences);
    }

    public Long getId() {
        return id;
    }

    public PolicyDocument getDocument() {
        return document;
    }

    public int getVersion() {
        return version;
    }

    public LocalDate getEffectiveFrom() {
        return effectiveFrom;
    }

    public String getLegalReview() {
        return legalReview;
    }

    public String getChangeSummary() {
        return changeSummary;
    }

    public String getBody() {
        return body;
    }

    public String getSha256() {
        return sha256;
    }

    public Instant getLoadedAt() {
        return loadedAt;
    }

    public Set<String> getAudiences() {
        return Set.copyOf(audiences);
    }
}
