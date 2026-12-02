package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.PasskeyNameRequest;
import dit.hua.gr.backend.dto.PasskeyRegistrationRequest;
import dit.hua.gr.backend.filter.JwtAuthenticationFilter;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.PasskeyService;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in user's own passkeys. */
@RestController
@RequestMapping("/api/account/passkeys")
public class PasskeyController {

    private final PasskeyService passkeys;

    public PasskeyController(PasskeyService passkeys) {
        this.passkeys = passkeys;
    }

    @PostMapping("/options")
    public ResponseEntity<PasskeyService.Ceremony> options(
            @AuthenticationPrincipal User user, @RequestAttribute(JwtAuthenticationFilter.SESSION_ID) UUID sid) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(passkeys.beginRegistration(user.getId(), sid));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PasskeyService.PasskeyView add(
            @AuthenticationPrincipal User user,
            @RequestAttribute(JwtAuthenticationFilter.SESSION_ID) UUID sid,
            @Valid @RequestBody PasskeyRegistrationRequest request) {
        return passkeys.finishRegistration(user.getId(), sid, request.ticket(), request.name(), request.credential());
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void rename(
            @AuthenticationPrincipal User user, @PathVariable long id, @Valid @RequestBody PasskeyNameRequest request) {
        passkeys.rename(user.getId(), id, request.name());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(
            @AuthenticationPrincipal User user,
            @RequestAttribute(JwtAuthenticationFilter.SESSION_ID) UUID sid,
            @PathVariable long id) {
        passkeys.remove(user.getId(), sid, id);
    }
}
