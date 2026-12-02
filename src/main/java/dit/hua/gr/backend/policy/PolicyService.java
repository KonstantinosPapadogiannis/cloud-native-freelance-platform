package dit.hua.gr.backend.policy;

import dit.hua.gr.backend.dto.PolicySummaryDto;
import dit.hua.gr.backend.dto.PolicyVersionDto;
import dit.hua.gr.backend.dto.PolicyVersionSummaryDto;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Role;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Read side of the policy registry. A caller sees only the versions of their audiences; a policy they may not read
 * answers exactly like one that does not exist.
 */
@Service
@Transactional(readOnly = true)
public class PolicyService {

    /** Effective dates are calendar dates of the platform, not of the server. */
    private static final ZoneId PLATFORM_ZONE = ZoneId.of("Europe/Athens");

    private final PolicyVersionRepository versions;
    private final Audiences audiences;
    private final Clock clock;
    private final PolicyText text;

    public PolicyService(PolicyVersionRepository versions, Audiences audiences, Clock clock, PolicyText text) {
        this.text = text;
        this.versions = versions;
        this.audiences = audiences;
        this.clock = clock;
    }

    public List<PolicySummaryDto> list(Role role) {
        Map<String, List<PolicyVersion>> bySlug = versions.findAllVisible(audiences.visibleTo(role)).stream()
                .collect(
                        Collectors.groupingBy(v -> v.getDocument().getSlug(), LinkedHashMap::new, Collectors.toList()));
        LocalDate today = today();
        return bySlug.values().stream()
                .map(history -> summary(history, today))
                .sorted(Comparator.comparing(PolicySummaryDto::slug))
                .toList();
    }

    /** The version in force on {@code asOf}, or today when it is null. */
    public PolicyVersionDto inForce(String slug, LocalDate asOf, Role role) {
        LocalDate today = today();
        return versions.findVisible(slug, asOf == null ? today : asOf, audiences.visibleTo(role)).stream()
                .findFirst()
                .map(v -> full(v, today))
                .orElseThrow(PolicyService::notFound);
    }

    public List<PolicyVersionSummaryDto> history(String slug, Role role) {
        List<PolicyVersion> history = versions.findVisibleHistory(slug, audiences.visibleTo(role));
        if (history.isEmpty()) {
            throw notFound();
        }
        LocalDate today = today();
        PolicyVersion current = current(history, today);
        return history.stream()
                .map(v -> new PolicyVersionSummaryDto(
                        v.getVersion(),
                        v.getEffectiveFrom(),
                        v.getLegalReview(),
                        v.getChangeSummary(),
                        v == current,
                        isUpcoming(v, today)))
                .toList();
    }

    public PolicyVersionDto version(String slug, int version, Role role) {
        return versions.findVisibleVersion(slug, version, audiences.visibleTo(role))
                .map(v -> full(v, today()))
                .orElseThrow(PolicyService::notFound);
    }

    /** {@code history} is one policy's visible versions, newest first. */
    private static PolicySummaryDto summary(List<PolicyVersion> history, LocalDate today) {
        PolicyVersion current = current(history, today);
        // The next one to take effect, not the furthest one.
        PolicyVersion upcoming = history.stream()
                .filter(v -> isUpcoming(v, today))
                .min(Comparator.comparing(PolicyVersion::getEffectiveFrom).thenComparingInt(PolicyVersion::getVersion))
                .orElse(null);
        PolicyVersion shown = current != null ? current : upcoming;
        return new PolicySummaryDto(
                shown.getDocument().getSlug(),
                shown.getDocument().getTitle(),
                current == null ? null : current.getVersion(),
                upcoming == null ? null : upcoming.getVersion(),
                upcoming == null ? null : upcoming.getEffectiveFrom(),
                shown.getLegalReview());
    }

    private static PolicyVersion current(List<PolicyVersion> newestFirst, LocalDate today) {
        return newestFirst.stream()
                .filter(v -> !isUpcoming(v, today))
                .findFirst()
                .orElse(null);
    }

    private static boolean isUpcoming(PolicyVersion v, LocalDate today) {
        return v.getEffectiveFrom().isAfter(today);
    }

    private PolicyVersionDto full(PolicyVersion v, LocalDate today) {
        return new PolicyVersionDto(
                v.getDocument().getSlug(),
                v.getDocument().getTitle(),
                v.getVersion(),
                v.getEffectiveFrom(),
                v.getLegalReview(),
                v.getChangeSummary(),
                text.fill(v.getBody()),
                isUpcoming(v, today));
    }

    private LocalDate today() {
        return LocalDate.ofInstant(clock.instant(), PLATFORM_ZONE);
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Policy not found");
    }
}
