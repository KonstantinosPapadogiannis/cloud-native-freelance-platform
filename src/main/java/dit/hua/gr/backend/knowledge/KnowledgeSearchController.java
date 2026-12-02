package dit.hua.gr.backend.knowledge;

import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.policy.Audiences;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Search of the texts a signed-in user may read. Audiences come from the user's role and the date from the server:
 * the request carries nothing but the question.
 */
@RestController
@RequestMapping("/api/knowledge")
public class KnowledgeSearchController {

    private static final ZoneId ATHENS = ZoneId.of("Europe/Athens");
    private static final String POLICY = "policy";

    public record SearchRequest(@NotBlank @Size(max = 500) String query) {}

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
    private final Clock clock;

    public KnowledgeSearchController(KnowledgeSearchClient client, Audiences audiences, Clock clock) {
        this.client = client;
        this.audiences = audiences;
        this.clock = clock;
    }

    @PostMapping("/search")
    public SearchResponse search(@Valid @RequestBody SearchRequest request, @AuthenticationPrincipal User user) {
        LocalDate today = LocalDate.ofInstant(clock.instant(), ATHENS);
        var answer = client.search(
                new KnowledgeSearchClient.Query(request.query(), audiences.visibleTo(user.getRole()), today));
        return new SearchResponse(
                answer.outcome(),
                answer.asOf(),
                answer.results().stream().map(Result::of).toList());
    }
}
