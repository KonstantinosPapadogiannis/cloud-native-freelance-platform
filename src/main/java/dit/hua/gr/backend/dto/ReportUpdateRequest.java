package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.ReportStatus;
import jakarta.validation.constraints.Size;

/**
 * An admin's decision on a report. {@code adminResponse} is an internal note the reporter never sees;
 * {@code reporterReply} is the only text they do. A missing status or a blank text keeps the previous one, and
 * closing a report (RESOLVED or DISMISSED) needs a non-blank reply, sent now or already stored.
 *
 * <p>{@code previousReply} is the reply the new one was written over, empty when there was none. If the stored
 * reply is no longer that one, nothing is saved. Left out, the new reply replaces whatever is stored.
 */
public record ReportUpdateRequest(
        ReportStatus status,
        @Size(max = 2000) String adminResponse,
        @Size(max = 2000) String reporterReply,
        @Size(max = 2000) String previousReply) {}
