package dit.hua.gr.backend.knowledge;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class QueryLogRetentionJobIT extends ApiTestBase {

    private static final Instant NOW = Instant.parse("2026-12-04T03:00:00Z");

    @Autowired
    private QueryLogRetentionJob job;

    @Autowired
    private QueryLogRepository log;

    @BeforeEach
    void setUp() {
        log.deleteAll();
        clock.set(NOW);
    }

    private Long rowAgedDays(long days) {
        QueryLog row = new QueryLog(
                7,
                "CLIENT",
                "κανόνες",
                new String[] {"REV-1.1"},
                new float[] {0.5f},
                "ok",
                12,
                NOW.minus(Duration.ofDays(days)));
        return log.save(row).getId();
    }

    @Test
    void nullsUserIdAfter30Days() {
        Long old = rowAgedDays(31);
        Long recent = rowAgedDays(29);

        job.expire();

        assertThat(log.findById(old).orElseThrow().getUserId()).isNull();
        assertThat(log.findById(recent).orElseThrow().getUserId()).isEqualTo(7);
    }

    @Test
    void deletesAfterRetention() {
        Long expired = rowAgedDays(181);
        Long kept = rowAgedDays(179);

        job.expire();

        assertThat(log.findById(expired)).isEmpty();
        assertThat(log.findById(kept)).isPresent();
    }
}
