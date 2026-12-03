package dit.hua.gr.backend.knowledge;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Detaches old searches from their user and deletes older ones. */
@Component
public class QueryLogRetentionJob {

    private final QueryLogRepository log;
    private final KnowledgeProperties properties;
    private final Clock clock;

    public QueryLogRetentionJob(QueryLogRepository log, KnowledgeProperties properties, Clock clock) {
        this.log = log;
        this.properties = properties;
        this.clock = clock;
    }

    @Scheduled(cron = "${knowledge.log-retention-cron:0 20 3 * * *}", zone = "Europe/Athens")
    @Transactional
    public void expire() {
        Instant now = clock.instant();
        log.deleteBefore(now.minus(Duration.ofDays(properties.logRetentionDays())));
        log.detachUsersBefore(now.minus(Duration.ofDays(properties.logIdentifiableDays())));
    }
}
