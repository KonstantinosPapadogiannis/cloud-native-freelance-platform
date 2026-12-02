package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** Refuses a sign-up from an address that has used up its attempts. */
@Component
public class RegistrationThrottle {

    private final RequestRateLimiter limiter;

    public RegistrationThrottle(@Qualifier("registrationLimiter") RequestRateLimiter limiter) {
        this.limiter = limiter;
    }

    public void check(String address) {
        if (!limiter.tryAcquire(address)) {
            throw new ApiException(
                    HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS, "Too many sign-up attempts");
        }
    }
}
