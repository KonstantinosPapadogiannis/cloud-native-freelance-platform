package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.ForgotPasswordRequest;
import dit.hua.gr.backend.dto.ResetPasswordRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.service.PasswordResetService;
import dit.hua.gr.backend.service.RequestRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/password")
public class PasswordResetController {

    private final PasswordResetService service;
    private final RequestRateLimiter ipLimiter;

    public PasswordResetController(PasswordResetService service,
                                   @Qualifier("passwordResetIpLimiter") RequestRateLimiter ipLimiter) {
        this.service = service;
        this.ipLimiter = ipLimiter;
    }

    @PostMapping("/forgot")
    public ResponseEntity<Map<String, String>> forgot(@Valid @RequestBody ForgotPasswordRequest request,
                                                      HttpServletRequest http) {
        if (!ipLimiter.tryAcquire(http.getRemoteAddr())) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS,
                    "Too many password reset requests");
        }
        service.requestReset(request.email());
        return ResponseEntity.accepted().body(Map.of("status", "ACCEPTED"));
    }

    @PostMapping("/reset")
    public ResponseEntity<Void> reset(@Valid @RequestBody ResetPasswordRequest request) {
        service.resetPassword(request.token(), request.password());
        return ResponseEntity.noContent().build();
    }
}
