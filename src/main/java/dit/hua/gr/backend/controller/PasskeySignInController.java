package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.PasskeySignInRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.AuthenticationResponse;
import dit.hua.gr.backend.service.PasskeyService;
import dit.hua.gr.backend.service.PasskeySignInService;
import dit.hua.gr.backend.service.RequestRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/public/passkeys")
public class PasskeySignInController {

    private final PasskeySignInService signIn;
    private final RequestRateLimiter limiter;

    public PasskeySignInController(PasskeySignInService signIn,
                                   @Qualifier("passkeyLimiter") RequestRateLimiter limiter) {
        this.signIn = signIn;
        this.limiter = limiter;
    }

    @PostMapping("/options")
    public ResponseEntity<PasskeyService.Ceremony> options(HttpServletRequest request) {
        limit(request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(signIn.begin());
    }

    @PostMapping("/session")
    public ResponseEntity<AuthenticationResponse> session(@Valid @RequestBody PasskeySignInRequest body,
                                                          HttpServletRequest request) {
        limit(request);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(signIn.signIn(body.ticket(), body.credential()));
    }

    private void limit(HttpServletRequest request) {
        if (!limiter.tryAcquire(request.getRemoteAddr())) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS,
                    "Too many sign-in attempts");
        }
    }
}
