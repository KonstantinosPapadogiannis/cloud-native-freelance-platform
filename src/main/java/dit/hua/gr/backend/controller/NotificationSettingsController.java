package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Which emails the signed-in client or freelancer wants. */
@RestController
@RequestMapping("/api/me/notification-settings")
@PreAuthorize("hasAnyRole('CLIENT', 'FREELANCER')")
public class NotificationSettingsController {

    public record Settings(@NotNull Boolean chatEmail) {}

    private final UserRepository users;

    public NotificationSettingsController(UserRepository users) {
        this.users = users;
    }

    @GetMapping
    public Settings read(Authentication authentication) {
        return new Settings(currentUser(authentication).isChatEmailEnabled());
    }

    @PutMapping
    public Settings change(Authentication authentication, @Valid @RequestBody Settings settings) {
        User user = currentUser(authentication);
        user.setChatEmailEnabled(settings.chatEmail());
        users.save(user);
        return settings;
    }

    private User currentUser(Authentication authentication) {
        return users.findByUsername(authentication.getName())
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
    }
}
