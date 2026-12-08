package dit.hua.gr.backend.model;

/**
 * Notification kinds. The backend stores only the type and a params map; the frontend builds the Greek text.
 * Param keys per type (the frontend template map mirrors this table):
 * <ul>
 *   <li>USER_REGISTERED: username, role</li>
 *   <li>ACCOUNT_APPROVED, ACCOUNT_REVOKED: reason</li>
 *   <li>PROJECT_SUBMITTED: projectId, projectTitle, username</li>
 *   <li>PROJECT_APPROVED, PROJECT_DENIED: projectId, projectTitle, reason</li>
 *   <li>APPLICATION_RECEIVED: projectId, projectTitle, username</li>
 *   <li>APPLICATION_ACCEPTED, APPLICATION_REJECTED, PROJECT_COMPLETED: projectId, projectTitle</li>
 *   <li>NEW_MESSAGE: projectId, projectTitle, username (the sender)</li>
 *   <li>REPORT_SUBMITTED: projectId, projectTitle, username (the reporter)</li>
 *   <li>REVIEW_RECEIVED: projectId, projectTitle, username (the author), rating</li>
 *   <li>REPORT_STATUS_CHANGED: projectId, projectTitle, status</li>
 *   <li>REPORT_REPLY_ADDED, REPORT_REPLY_UPDATED: projectId, projectTitle (never the reply text)</li>
 * </ul>
 */
public enum NotificationType {
    APPLICATION_RECEIVED,
    APPLICATION_ACCEPTED,
    APPLICATION_REJECTED,
    PROJECT_COMPLETED,
    NEW_MESSAGE,
    REPORT_STATUS_CHANGED,
    USER_REGISTERED,
    ACCOUNT_APPROVED,
    ACCOUNT_REVOKED,
    PROJECT_SUBMITTED,
    PROJECT_APPROVED,
    PROJECT_DENIED,
    REPORT_SUBMITTED,
    REVIEW_RECEIVED,
    REPORT_REPLY_ADDED,
    REPORT_REPLY_UPDATED
}
