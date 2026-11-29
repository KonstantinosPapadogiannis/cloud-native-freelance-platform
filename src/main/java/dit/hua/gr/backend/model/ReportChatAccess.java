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

/** An admin's read of one page of the conversation behind a report. Written once, never updated. */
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

    @Column(nullable = false, updatable = false)
    private int page;

    @Column(name = "accessed_at", nullable = false, updatable = false)
    private Instant accessedAt;

    protected ReportChatAccess() {
    }

    public ReportChatAccess(Report report, User admin, String adminUsername, int page) {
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

    public int getPage() {
        return page;
    }

    public Instant getAccessedAt() {
        return accessedAt;
    }
}
