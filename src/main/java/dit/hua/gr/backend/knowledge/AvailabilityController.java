package dit.hua.gr.backend.knowledge;

import dit.hua.gr.backend.model.User;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Why an action is or is not available to the signed-in user on one project. Reads only. */
@RestController
@RequestMapping("/api/knowledge")
public class AvailabilityController {

    private final AvailabilityService availability;

    public AvailabilityController(AvailabilityService availability) {
        this.availability = availability;
    }

    @GetMapping("/availability")
    public AvailabilityService.Availability check(
            @RequestParam String action,
            @RequestParam Integer target,
            @RequestParam(required = false) String freelancer,
            @AuthenticationPrincipal User user) {
        return availability.check(action, target, freelancer, user);
    }
}
