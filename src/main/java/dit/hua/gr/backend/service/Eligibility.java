package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import java.util.List;
import org.springframework.http.HttpStatus;

/**
 * Whether an action is allowed right now and, when it is not, why. Reasons are in the order the write path
 * checks them, so the first one is the error the write path throws.
 */
public record Eligibility(boolean allowed, List<ErrorCode> reasons) {

    private static final Eligibility OK = new Eligibility(true, List.of());

    public Eligibility {
        reasons = List.copyOf(reasons);
    }

    public static Eligibility ok() {
        return OK;
    }

    public static Eligibility refused(ErrorCode... reasons) {
        if (reasons.length == 0) {
            throw new IllegalArgumentException("A refusal needs at least one reason");
        }
        return new Eligibility(false, List.of(reasons));
    }

    public ErrorCode firstReason() {
        return reasons.get(0);
    }

    /** The error a write path throws for a refusal: the HTTP status and code of the first reason. */
    public ApiException toException(String detail) {
        return new ApiException(statusOf(firstReason()), firstReason(), detail);
    }

    static HttpStatus statusOf(ErrorCode code) {
        return switch (code) {
            case FORBIDDEN, NOT_PROJECT_OWNER -> HttpStatus.FORBIDDEN;
            case NOT_FOUND -> HttpStatus.NOT_FOUND;
            case REASON_REQUIRED -> HttpStatus.BAD_REQUEST;
            case PROJECT_WRONG_STATE,
                    PROJECT_IN_USE,
                    APPLICATION_DUPLICATE,
                    APPLICATION_WRONG_STATE,
                    REVIEW_DUPLICATE,
                    CHAT_UNAVAILABLE -> HttpStatus.CONFLICT;
            default -> throw new IllegalArgumentException("No eligibility status for " + code);
        };
    }
}
