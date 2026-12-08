package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.ReportStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * An admin's decision on a report. {@code adminResponse} is an internal note the reporter never sees;
 * {@code reporterReply} is the only text they do. A blank value of either keeps the previous one, and closing a
 * report (RESOLVED or DISMISSED) needs a non-blank reply, sent now or already stored.
 */
public record ReportUpdateRequest(
        @NotNull ReportStatus status,
        @Size(max = 2000) String adminResponse,
        @Size(max = 2000) String reporterReply) {}
