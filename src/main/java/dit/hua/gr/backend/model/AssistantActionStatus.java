package dit.hua.gr.backend.model;

public enum AssistantActionStatus {
    PENDING,
    EXECUTING,
    CONFIRMED,
    CANCELLED,
    EXPIRED,
    FAILED,
    /** The call was cut off: the change may or may not have happened, so it is never retried. */
    UNKNOWN
}
