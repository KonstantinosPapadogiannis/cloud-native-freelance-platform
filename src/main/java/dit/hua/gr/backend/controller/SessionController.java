package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.filter.JwtAuthenticationFilter;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.AuthSessionService;
import dit.hua.gr.backend.service.AuthSessionService.SessionStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** The caller's own sign-in session. Only {@code /activity} extends it; the browser calls it on real user input. */
@RestController
@RequestMapping("/api")
public class SessionController {

    private final AuthSessionService sessions;

    public SessionController(AuthSessionService sessions) {
        this.sessions = sessions;
    }

    /** What the help page tells a visitor; public, and says nothing about any account. */
    @GetMapping("/public/auth/session-policy")
    public SessionPolicy policy() {
        return new SessionPolicy(sessions.idleTimeout().toMinutes());
    }

    public record SessionPolicy(long idleTimeoutMinutes) {
    }

    @GetMapping("/session")
    public SessionStatus status(@RequestAttribute(JwtAuthenticationFilter.SESSION_ID) UUID sid) {
        return sessions.status(sid);
    }

    @PostMapping("/session/activity")
    public SessionStatus activity(@RequestAttribute(JwtAuthenticationFilter.SESSION_ID) UUID sid,
                                  @AuthenticationPrincipal User user) {
        return sessions.touch(sid, user.getId());
    }

    /** Ends this session only; the user's other devices stay signed in. */
    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@RequestAttribute(JwtAuthenticationFilter.SESSION_ID) UUID sid,
                                       @AuthenticationPrincipal User user) {
        sessions.revoke(sid, user.getId());
        return ResponseEntity.noContent().build();
    }
}
