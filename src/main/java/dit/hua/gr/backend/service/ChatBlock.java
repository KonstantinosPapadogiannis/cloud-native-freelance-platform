package dit.hua.gr.backend.service;

/** Why nobody, or not yet this side, may write in a conversation. */
public enum ChatBlock {
    /** Only the client starts a conversation with an applicant. */
    AWAITING_CLIENT,
    APPLICATION_REJECTED,
    PROJECT_CLOSED,
    /** The client named no freelancer and the project has none assigned. */
    NOT_ASSIGNED
}
