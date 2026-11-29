package dit.hua.gr.backend.policy;

import dit.hua.gr.backend.dto.PolicySummaryDto;
import dit.hua.gr.backend.dto.PolicyVersionDto;
import dit.hua.gr.backend.dto.PolicyVersionSummaryDto;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

/** Read-only policy texts. Anonymous callers are allowed; a signed-in caller also sees their role's policies. */
@RestController
@RequestMapping("/api/public/policies")
public class PolicyController {

    private final PolicyService policies;

    public PolicyController(PolicyService policies) {
        this.policies = policies;
    }

    @GetMapping
    public List<PolicySummaryDto> list(@AuthenticationPrincipal User user) {
        return policies.list(role(user));
    }

    @GetMapping("/{slug}")
    public PolicyVersionDto inForce(
            @PathVariable String slug,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate asOf,
            @AuthenticationPrincipal User user) {
        return policies.inForce(slug, asOf, role(user));
    }

    @GetMapping("/{slug}/versions")
    public List<PolicyVersionSummaryDto> history(@PathVariable String slug, @AuthenticationPrincipal User user) {
        return policies.history(slug, role(user));
    }

    @GetMapping("/{slug}/versions/{version}")
    public PolicyVersionDto version(@PathVariable String slug, @PathVariable int version,
                                    @AuthenticationPrincipal User user) {
        return policies.version(slug, version, role(user));
    }

    private static Role role(User user) {
        return user == null ? null : user.getRole();
    }
}
