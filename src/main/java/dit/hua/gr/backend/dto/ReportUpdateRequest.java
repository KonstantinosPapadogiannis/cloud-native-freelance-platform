package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.ReportStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** An admin's decision on a report. A blank response keeps the previous one. */
public record ReportUpdateRequest(
        @NotNull ReportStatus status,
        @Size(max = 2000) String adminResponse) {
}
