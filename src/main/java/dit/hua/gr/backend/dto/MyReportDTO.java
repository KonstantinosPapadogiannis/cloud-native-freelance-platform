package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.Report;
import dit.hua.gr.backend.model.ReportStatus;
import dit.hua.gr.backend.util.IsoTime;

/**
 * A report as its reporter sees it. A separate type from {@link ReportDTO} so that nothing internal can reach
 * them: no admin note, no reported user, no reporter name, no conversation, nothing about third parties.
 */
public record MyReportDTO(
        Integer id,
        Integer projectId,
        String projectTitle,
        String reason,
        ReportStatus status,
        String createdAt,
        String reporterReply,
        String reporterReplyAt,
        String reporterReplyUpdatedAt) {

    public static MyReportDTO from(Report report) {
        return new MyReportDTO(
                report.getId(),
                report.getProject() != null ? report.getProject().getId() : null,
                report.getProjectTitle(),
                report.getDescription(),
                report.getStatus(),
                IsoTime.format(report.getCreatedAt()),
                report.getReporterReply(),
                report.getReporterReplyAt() == null ? null : IsoTime.format(report.getReporterReplyAt()),
                report.getReporterReplyUpdatedAt() == null ? null : IsoTime.format(report.getReporterReplyUpdatedAt()));
    }
}
