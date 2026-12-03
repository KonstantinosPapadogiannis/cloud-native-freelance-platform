package dit.hua.gr.backend.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * The legacy {@code description} field name is still accepted so existing clients keep working. {@code freelancer}
 * names the conversation a client reports from, and wins over {@code reportedUserId}.
 */
public record ReportRequest(
        @NotNull Integer projectId,

        @NotBlank @Size(max = 2000) @JsonAlias("description")
        String reason,

        Integer reportedUserId,
        String freelancer) {}
