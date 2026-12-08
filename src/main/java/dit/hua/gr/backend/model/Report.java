package dit.hua.gr.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "reports")
public class Report {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id", nullable = false)
    @JsonIgnoreProperties({"applications", "reports", "hibernateLazyInitializer"})
    private Project project;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reporter_id", nullable = false)
    @JsonIgnoreProperties({"applications", "projects", "hibernateLazyInitializer"})
    private User reporter;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reported_user_id")
    @JsonIgnoreProperties({"applications", "projects", "hibernateLazyInitializer"})
    private User reportedUser;

    /** The freelancer side of the one conversation this report concerns, fixed when filed; null when none. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "chat_freelancer_id")
    @JsonIgnore
    private User chatFreelancer;

    @Column(nullable = false, length = 2000)
    private String description;

    @Enumerated(EnumType.STRING)
    private ReportStatus status = ReportStatus.PENDING;

    @Column(nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    /** Internal admin note. The reporter never sees it. */
    @Column(length = 2000)
    private String adminResponse;

    /** The only admin text the reporter sees. Once written it can be corrected, never removed. */
    @Column(length = 2000)
    private String reporterReply;

    /** When the first non-blank reply was written. Set once; a database trigger refuses any later change. */
    private LocalDateTime reporterReplyAt;

    /** When the reply text was last corrected; null until the first correction. */
    private LocalDateTime reporterReplyUpdatedAt;

    /** What {@link #applyReporterReply} did. */
    public enum ReplyChange {
        NONE,
        ADDED,
        UPDATED
    }

    /**
     * The one place the reply and its two timestamps change. A blank or unchanged text does nothing; the first
     * text sets {@code reporterReplyAt} for good; a different text later only moves {@code reporterReplyUpdatedAt}.
     */
    public ReplyChange applyReporterReply(String incoming, LocalDateTime now) {
        String text = incoming == null ? "" : incoming.trim();
        if (text.isEmpty() || text.equals(reporterReply)) {
            return ReplyChange.NONE;
        }
        if (reporterReply == null) {
            reporterReply = text;
            reporterReplyAt = now;
            return ReplyChange.ADDED;
        }
        reporterReply = text;
        // never before the first reply, whatever the clock did (a DST change, another instance's skew)
        reporterReplyUpdatedAt = now.isBefore(reporterReplyAt) ? reporterReplyAt : now;
        return ReplyChange.UPDATED;
    }

    // Derived values the frontend reads; they are not columns.
    @Transient
    public String getProjectTitle() {
        return project != null ? project.getTitle() : null;
    }

    @Transient
    public String getReporterUsername() {
        return reporter != null ? reporter.getUsername() : null;
    }

    public Integer getId() {
        return id;
    }

    public Project getProject() {
        return project;
    }

    public User getReporter() {
        return reporter;
    }

    public User getReportedUser() {
        return reportedUser;
    }

    public void setReportedUser(User reportedUser) {
        this.reportedUser = reportedUser;
    }

    public User getChatFreelancer() {
        return chatFreelancer;
    }

    public void setChatFreelancer(User chatFreelancer) {
        this.chatFreelancer = chatFreelancer;
    }

    public String getDescription() {
        return description;
    }

    public ReportStatus getStatus() {
        return status;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public String getAdminResponse() {
        return adminResponse;
    }

    public String getReporterReply() {
        return reporterReply;
    }

    public LocalDateTime getReporterReplyAt() {
        return reporterReplyAt;
    }

    public LocalDateTime getReporterReplyUpdatedAt() {
        return reporterReplyUpdatedAt;
    }

    public void setId(Integer id) {
        this.id = id;
    }

    public void setProject(Project project) {
        this.project = project;
    }

    public void setReporter(User reporter) {
        this.reporter = reporter;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public void setStatus(ReportStatus status) {
        this.status = status;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }

    public void setAdminResponse(String adminResponse) {
        this.adminResponse = adminResponse;
    }
}
