package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.AdminStatsDTO;
import dit.hua.gr.backend.dto.FreelancerStatsDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.service.StatsService;
import dit.hua.gr.backend.service.UserService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class StatsController {

    private final StatsService stats;
    private final UserService userService;

    public StatsController(StatsService stats, UserService userService) {
        this.stats = stats;
        this.userService = userService;
    }

    @GetMapping("/api/admin/stats")
    @PreAuthorize("hasRole('ADMIN')")
    public AdminStatsDTO admin() {
        return stats.admin();
    }

    @GetMapping("/api/freelancer/stats")
    @PreAuthorize("hasRole('FREELANCER')")
    public FreelancerStatsDTO freelancer(Authentication authentication) {
        return stats.freelancer(userService
                .findUserByUsername(authentication.getName())
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user")));
    }
}
