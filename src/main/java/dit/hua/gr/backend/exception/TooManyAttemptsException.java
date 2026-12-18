package dit.hua.gr.backend.exception;

import java.time.Duration;
import org.springframework.http.HttpStatus;

/** A 429 that tells the client how long to wait, as a Retry-After header and as {@code retryAfterSeconds}. */
public class TooManyAttemptsException extends ApiException {

    private final long retryAfterSeconds;

    public TooManyAttemptsException(String detail, Duration retryAfter) {
        super(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS, detail);
        // Rounded up, so a client that waits this long is never refused again for the same delay.
        long seconds = (retryAfter.toMillis() + 999) / 1000;
        this.retryAfterSeconds = Math.max(1, seconds);
    }

    public long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
