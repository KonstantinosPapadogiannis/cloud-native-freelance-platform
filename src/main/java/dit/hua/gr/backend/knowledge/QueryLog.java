package dit.hua.gr.backend.knowledge;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/** One answered search. {@code query} is already redacted; {@code userId} is cleared when the row ages. */
@Entity
@Table(name = "knowledge_query_log")
public class QueryLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id")
    private Integer userId;

    @Column(nullable = false, length = 20)
    private String role;

    @Column(nullable = false, columnDefinition = "text")
    private String query;

    @Column(name = "result_ids", nullable = false, columnDefinition = "text array")
    private String[] resultIds;

    @Column(nullable = false, columnDefinition = "real array")
    private float[] scores;

    @Column(nullable = false, length = 40)
    private String outcome;

    @Column(name = "latency_ms", nullable = false)
    private int latencyMs;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    protected QueryLog() {}

    public QueryLog(
            Integer userId,
            String role,
            String query,
            String[] resultIds,
            float[] scores,
            String outcome,
            int latencyMs,
            Instant createdAt) {
        this.userId = userId;
        this.role = role;
        this.query = query;
        this.resultIds = resultIds;
        this.scores = scores;
        this.outcome = outcome;
        this.latencyMs = latencyMs;
        this.createdAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public Integer getUserId() {
        return userId;
    }

    public String getRole() {
        return role;
    }

    public String getQuery() {
        return query;
    }

    public String[] getResultIds() {
        return resultIds;
    }

    public float[] getScores() {
        return scores;
    }

    public String getOutcome() {
        return outcome;
    }

    public int getLatencyMs() {
        return latencyMs;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
