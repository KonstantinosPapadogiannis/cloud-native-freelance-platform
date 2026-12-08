package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.ReportStatus;
import dit.hua.gr.backend.util.IsoTime;
import java.time.LocalDateTime;

public class ReportDTO {
    private Integer id;
    private Integer projectId;
    private String projectTitle;
    private String reporterUsername;
    private String description;
    private ReportStatus status;
    private String createdAt;
    private String adminResponse;
    private String conversationFreelancer;
    private String reporterReply;
    private String reporterReplyAt;
    private String reporterReplyUpdatedAt;

    public ReportDTO(
            Integer id,
            String projectTitle,
            String reporterUsername,
            String description,
            ReportStatus status,
            LocalDateTime createdAt,
            String adminResponse) {
        this.id = id;
        this.projectTitle = projectTitle;
        this.reporterUsername = reporterUsername;
        this.description = description;
        this.status = status;
        this.createdAt = createdAt == null ? null : IsoTime.format(createdAt);
        this.adminResponse = adminResponse;
    }

    public ReportDTO(
            Integer id,
            Integer projectId,
            String projectTitle,
            String reporterUsername,
            String description,
            ReportStatus status,
            LocalDateTime createdAt,
            String adminResponse) {
        this(id, projectTitle, reporterUsername, description, status, createdAt, adminResponse);
        this.projectId = projectId;
    }

    /** Whose conversation an admin may read through this report; null when there is none or the report is closed. */
    public String getConversationFreelancer() {
        return conversationFreelancer;
    }

    public void setConversationFreelancer(String conversationFreelancer) {
        this.conversationFreelancer = conversationFreelancer;
    }

    /** The text the reporter sees, with when it was first written and last corrected. */
    public void setReporterReply(String reply, LocalDateTime firstAt, LocalDateTime updatedAt) {
        this.reporterReply = reply;
        this.reporterReplyAt = firstAt == null ? null : IsoTime.format(firstAt);
        this.reporterReplyUpdatedAt = updatedAt == null ? null : IsoTime.format(updatedAt);
    }

    public String getReporterReply() {
        return reporterReply;
    }

    public String getReporterReplyAt() {
        return reporterReplyAt;
    }

    public String getReporterReplyUpdatedAt() {
        return reporterReplyUpdatedAt;
    }

    private String reporterName;

    public String getReporterName() {
        return reporterName;
    }

    public void setReporterName(String reporterName) {
        this.reporterName = reporterName;
    }

    public Integer getProjectId() {
        return projectId;
    }

    /** Same value as {@code description}; the redesigned UI uses this name. */
    public String getReason() {
        return description;
    }

    public Integer getId() {
        return id;
    }

    public String getProjectTitle() {
        return projectTitle;
    }

    public String getReporterUsername() {
        return reporterUsername;
    }

    public String getDescription() {
        return description;
    }

    public ReportStatus getStatus() {
        return status;
    }

    public String getCreatedAt() {
        return createdAt;
    }

    public String getAdminResponse() {
        return adminResponse;
    }
}
