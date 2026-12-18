package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.LoginRequest;
import dit.hua.gr.backend.dto.PendingStatusRequest;
import dit.hua.gr.backend.dto.RegisterRequest;
import dit.hua.gr.backend.dto.RegisterResponse;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.exception.TooManyAttemptsException;
import dit.hua.gr.backend.model.AuthenticationResponse;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.service.AccountLoginThrottle;
import dit.hua.gr.backend.service.AuthenticationService;
import dit.hua.gr.backend.service.RegistrationThrottle;
import dit.hua.gr.backend.service.RequestRateLimiter;
import dit.hua.gr.backend.service.SignUpTicketService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class AuthenticationController {

    private final AuthenticationService authservice;

    private final RegistrationThrottle throttle;

    private final RequestRateLimiter loginLimiter;
    private final AccountLoginThrottle accountThrottle;
    private final RequestRateLimiter pendingStatusLimiter;

    private final SignUpTicketService tickets;

    private final UserRepository users;

    public AuthenticationController(
            AuthenticationService authservice,
            RegistrationThrottle throttle,
            @Qualifier("loginLimiter") RequestRateLimiter loginLimiter,
            AccountLoginThrottle accountThrottle,
            @Qualifier("pendingStatusLimiter") RequestRateLimiter pendingStatusLimiter,
            SignUpTicketService tickets,
            UserRepository users) {
        this.tickets = tickets;
        this.users = users;
        this.loginLimiter = loginLimiter;
        this.accountThrottle = accountThrottle;
        this.pendingStatusLimiter = pendingStatusLimiter;
        this.throttle = throttle;
        this.authservice = authservice;
    }

    @PostMapping("/register")
    public ResponseEntity<RegisterResponse> register(
            @Valid @RequestBody RegisterRequest request, HttpServletRequest http) {
        throttle.check(http.getRemoteAddr());
        RegisterResponse registered = authservice.register(request);
        User user = users.findById(registered.id()).orElseThrow();
        return ResponseEntity.status(HttpStatus.CREATED).body(registered.withPendingTicket(tickets.issue(user)));
    }

    /** 204 while the account waits for approval, then a session once; 404 for a spent or unknown ticket; 429 past the
     * per-address poll limit. */
    @PostMapping("/register/status")
    public ResponseEntity<AuthenticationResponse> pendingStatus(
            @Valid @RequestBody PendingStatusRequest request, HttpServletRequest http) {
        if (!pendingStatusLimiter.tryAcquire(http.getRemoteAddr())) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS, "Too many status checks");
        }
        return tickets.redeem(request.ticket())
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PostMapping("/login")
    public ResponseEntity<AuthenticationResponse> Login(
            @Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        String address = http.getRemoteAddr();
        // Taken before the password is checked, so parallel guesses cannot pass the limit together.
        if (!loginLimiter.tryAcquire(address)) {
            throw new ApiException(
                    HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS, "Too many sign-in attempts");
        }
        // Then the account, whatever address the guess comes from. A refused attempt is no failure of this address.
        Optional<Duration> wait = accountThrottle.tryAttempt(request.username());
        if (wait.isPresent()) {
            loginLimiter.release(address);
            throw new TooManyAttemptsException("Too many sign-in attempts", wait.get());
        }
        boolean refused = false;
        boolean passwordRight = false;
        try {
            AuthenticationResponse response = authservice.authenticate(request);
            passwordRight = true;
            return ResponseEntity.ok(response);
        } catch (ApiException e) {
            refused = e.getStatus() == HttpStatus.UNAUTHORIZED;
            // The password is checked before the approval state, so any other refusal means the password was right.
            passwordRight = !refused;
            throw e;
        } finally {
            if (!refused) {
                loginLimiter.release(address);
            }
            if (passwordRight) {
                accountThrottle.succeeded(request.username());
            }
        }
    }
}
