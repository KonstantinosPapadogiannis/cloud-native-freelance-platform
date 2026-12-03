package dit.hua.gr.backend.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

/** An admin's read of one page, or one file, of the conversation behind a report. Written once, never updated. */
@Entity
@Table(name = "report_chat_access")
public class ReportChatAccess {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "report_id", nullable = false, updatable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Report report;

    /** Null once the admin's account is deleted; {@link #adminUsername} keeps the name. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "admin_id", updatable = false)
    @OnDelete(action = OnDeleteAction.SET_NULL)
    private User admin;

    @Column(name = "admin_username", nullable = false, updatable = false, columnDefinition = "text")
    private String adminUsername;

    /** Null when the read was an attachment. */
    @Column(updatable = false)
    private Integer page;

    /** The message whose file was opened; null when a page was read. */
    @Column(name = "message_id", updatable = false)
    private Long messageId;

    @Column(name = "accessed_at", nullable = false, updatable = false)
    private Instant accessedAt;

    protected ReportChatAccess() {}

    public static ReportChatAccess ofPage(Report report, User admin, String adminUsername, int page) {
        return new ReportChatAccess(report, admin, adminUsername, page, null);
    }

    public static ReportChatAccess ofAttachment(Report report, User admin, String adminUsername, Long messageId) {
        return new ReportChatAccess(report, admin, adminUsername, null, messageId);
    }

    private ReportChatAccess(Report report, User admin, String adminUsername, Integer page, Long messageId) {
        this.messageId = messageId;
        this.report = report;
        this.admin = admin;
        this.adminUsername = adminUsername;
        this.page = page;
        this.accessedAt = Instant.now();
    }

    public Report getReport() {
        return report;
    }

    public User getAdmin() {
        return admin;
    }

    public String getAdminUsername() {
        return adminUsername;
    }

    public Long getMessageId() {
        return messageId;
    }

    public Integer getPage() {
        return page;
    }

    public Instant getAccessedAt() {
        return accessedAt;
    }
}
