package dit.hua.gr.backend.knowledge;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.policy.Audiences;
import dit.hua.gr.backend.service.RequestRateLimiter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Search of the texts a signed-in user may read. Audiences come from the user's role, never from the request. An
 * earlier {@code asOf} date reads the texts then in force. Each answered search is logged with the question redacted.
 */
@RestController
@RequestMapping("/api/knowledge")
public class KnowledgeSearchController {

    private static final ZoneId ATHENS = ZoneId.of("Europe/Athens");
    private static final String POLICY = "policy";
    private static final Logger LOG = LoggerFactory.getLogger(KnowledgeSearchController.class);

    /** {@code routeHint} is the page the user is on. Nothing uses it yet. */
    public record SearchRequest(@NotBlank @Size(max = 500) String query, LocalDate asOf, String routeHint) {}

    /** {@code version} is set for policy sections only; help articles and the catalogue have none. */
    public record Result(
            String kind,
            String slug,
            Integer version,
            String clauseId,
            String title,
            String text,
            String url,
            double score) {

        static Result of(KnowledgeSearchClient.Found found) {
            // The corpus names a policy version "slug/number".
            int slash = POLICY.equals(found.kind()) ? found.ref().lastIndexOf('/') : -1;
            String slug = slash < 0 ? found.ref() : found.ref().substring(0, slash);
            Integer version = slash < 0 ? null : Integer.valueOf(found.ref().substring(slash + 1));
            return new Result(
                    found.kind(),
                    slug,
                    version,
                    found.clauseId(),
                    found.title(),
                    found.text(),
                    found.url(),
                    found.score());
        }
    }

    public record SearchResponse(String outcome, LocalDate asOf, List<Result> results) {}

    private final KnowledgeSearchClient client;
    private final Audiences audiences;
    private final QueryLogRepository log;
    private final RequestRateLimiter limiter;
    private final Clock clock;

    public KnowledgeSearchController(
            KnowledgeSearchClient client,
            Audiences audiences,
            QueryLogRepository log,
            KnowledgeProperties properties,
            Clock clock) {
        this.client = client;
        this.audiences = audiences;
        this.log = log;
        this.limiter = new RequestRateLimiter(properties.maxSearchesPerMinute(), Duration.ofMinutes(1), clock);
        this.clock = clock;
    }

    @PostMapping("/search")
    public SearchResponse search(@Valid @RequestBody SearchRequest request, @AuthenticationPrincipal User user) {
        LocalDate today = LocalDate.ofInstant(clock.instant(), ATHENS);
        LocalDate asOf = request.asOf() == null ? today : request.asOf();
        if (asOf.isAfter(today)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "asOf cannot be in the future");
        }
        if (!limiter.tryAcquire(String.valueOf(user.getId()))) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS, "Too many searches");
        }
        long started = System.nanoTime();
        var answer = client.search(
                new KnowledgeSearchClient.Query(request.query(), audiences.visibleTo(user.getRole()), asOf));
        record(request.query(), user, answer, Duration.ofNanos(System.nanoTime() - started));
        return new SearchResponse(
                answer.outcome(),
                answer.asOf(),
                answer.results().stream().map(Result::of).toList());
    }

    /** The log is a by-product: failing to write it never fails the search. */
    private void record(String query, User user, KnowledgeSearchClient.Answer answer, Duration latency) {
        try {
            float[] scores = new float[answer.results().size()];
            String[] ids = new String[scores.length];
            for (int i = 0; i < scores.length; i++) {
                var found = answer.results().get(i);
                ids[i] = found.clauseId() == null ? found.ref() : found.clauseId();
                scores[i] = (float) found.score();
            }
            log.save(new QueryLog(
                    user.getId(),
                    user.getRole().name(),
                    QueryRedactor.redact(query),
                    ids,
                    scores,
                    answer.outcome(),
                    Math.toIntExact(latency.toMillis()),
                    clock.instant()));
        } catch (RuntimeException e) {
            // The message may repeat the question, which is not logged.
            LOG.warn("Could not log a knowledge search: {}", e.getClass().getSimpleName());
        }
    }
}
