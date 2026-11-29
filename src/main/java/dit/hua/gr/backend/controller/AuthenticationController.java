package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.service.RegistrationThrottle;
import dit.hua.gr.backend.service.RequestRateLimiter;
import org.springframework.beans.factory.annotation.Qualifier;
import jakarta.servlet.http.HttpServletRequest;
import dit.hua.gr.backend.dto.LoginRequest;
import dit.hua.gr.backend.dto.RegisterRequest;
import dit.hua.gr.backend.dto.RegisterResponse;
import dit.hua.gr.backend.model.AuthenticationResponse;
import dit.hua.gr.backend.service.AuthenticationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RequestMapping;

@RestController
@RequestMapping("/api")
public class AuthenticationController {

    private  final AuthenticationService authservice;

    private final RegistrationThrottle throttle;

    private final RequestRateLimiter loginLimiter;

    public AuthenticationController(AuthenticationService authservice, RegistrationThrottle throttle,
                                    @Qualifier("loginLimiter") RequestRateLimiter loginLimiter) {
        this.loginLimiter = loginLimiter;
        this.throttle = throttle;
        this.authservice = authservice;
    }

    @PostMapping("/register")
    public ResponseEntity<RegisterResponse> register(@Valid @RequestBody RegisterRequest request,
                                                     HttpServletRequest http) {
        throttle.check(http.getRemoteAddr());
        return ResponseEntity.status(HttpStatus.CREATED).body(authservice.register(request));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthenticationResponse> Login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest http
    ){
        String address = http.getRemoteAddr();
        // Taken before the password is checked, so parallel guesses cannot pass the limit together.
        if (!loginLimiter.tryAcquire(address)) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS,
                    "Too many sign-in attempts");
        }
        boolean refused = false;
        try {
            return ResponseEntity.ok(authservice.authenticate(request));
        } catch (ApiException e) {
            refused = e.getStatus() == HttpStatus.UNAUTHORIZED;
            throw e;
        } finally {
            if (!refused) {
                loginLimiter.release(address);
            }
        }
    }



}
