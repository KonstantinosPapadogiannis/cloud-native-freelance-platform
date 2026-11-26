package dit.hua.gr.backend.exception;

/** Stable, machine-readable error codes returned in the {@code code} field of every error body. */
public enum ErrorCode {
    VALIDATION_FAILED,
    NOT_FOUND,
    FORBIDDEN,
    UNAUTHENTICATED,
    ACCOUNT_PENDING,
    USERNAME_TAKEN,
    EMAIL_TAKEN,
    PROJECT_WRONG_STATE,
    NOT_PROJECT_OWNER,
    APPLICATION_DUPLICATE,
    APPLICATION_WRONG_STATE,
    REASON_REQUIRED,
    USER_IN_USE,
    CHAT_UNAVAILABLE,
    REVIEW_DUPLICATE,
    INVALID_IMAGE,
    PROFILE_REQUIRED,
    ASSISTANT_KEY_REQUIRED,
    ASSISTANT_ACTION_GONE,
    ASSISTANT_STATE_CONFLICT,
    INTERNAL
}
