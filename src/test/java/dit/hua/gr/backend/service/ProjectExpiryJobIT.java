package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class ProjectExpiryJobIT extends ApiTestBase {

    @Autowired
    ProjectExpiryJob job;

    User client;

    @BeforeEach
    void setUp() {
        client = createUser("client", Role.CLIENT, true);
    }

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    private Project projectWith(ProjectStatus status, LocalDate deadline) {
        Project p = createProject(client, status);
        p.setDeadline(deadline);
        return projects.save(p);
    }

    private ProjectStatus statusOf(Project p) {
        return projects.findById(p.getId()).orElseThrow().getProjectStatus();
    }

    @Test
    void overdueApprovedAndPendingProjectsBecomeExpired() {
        LocalDate yesterday = LocalDate.now().minusDays(1);
        Project approved = projectWith(ProjectStatus.APPROVED, yesterday);
        Project pending = projectWith(ProjectStatus.PENDING, yesterday);

        job.expireOverdue();

        assertThat(statusOf(approved)).isEqualTo(ProjectStatus.EXPIRED);
        assertThat(statusOf(pending)).isEqualTo(ProjectStatus.EXPIRED);
        Project reloaded = projects.findById(approved.getId()).orElseThrow();
        assertThat(reloaded.getStatusChangedAt()).isNotNull();
    }

    @Test
    void inProgressAndCompletedAreUntouched() {
        LocalDate yesterday = LocalDate.now().minusDays(1);
        Project inProgress = projectWith(ProjectStatus.IN_PROGRESS, yesterday);
        Project completed = projectWith(ProjectStatus.COMPLETED, yesterday);

        job.expireOverdue();

        assertThat(statusOf(inProgress)).isEqualTo(ProjectStatus.IN_PROGRESS);
        assertThat(statusOf(completed)).isEqualTo(ProjectStatus.COMPLETED);
    }

    @Test
    void futureDeadlineIsUntouched() {
        Project approved = projectWith(ProjectStatus.APPROVED, LocalDate.now().plusDays(1));
        Project today = projectWith(ProjectStatus.APPROVED, LocalDate.now());

        job.expireOverdue();

        assertThat(statusOf(approved)).isEqualTo(ProjectStatus.APPROVED);
        assertThat(statusOf(today)).isEqualTo(ProjectStatus.APPROVED);
    }

    @Test
    void jobIsIdempotent() {
        Project approved = projectWith(ProjectStatus.APPROVED, LocalDate.now().minusDays(2));

        job.expireOverdue();
        job.expireOverdue();

        assertThat(statusOf(approved)).isEqualTo(ProjectStatus.EXPIRED);
    }

    @Test
    void daysChangeAtMidnightInGreece() {
        // 00:30 on 16 June in Athens (UTC+3) is still 15 June in UTC
        clock.set(Instant.parse("2030-06-15T21:30:00Z"));
        Project dueYesterday = projectWith(ProjectStatus.APPROVED, LocalDate.of(2030, 6, 15));
        Project dueToday = projectWith(ProjectStatus.APPROVED, LocalDate.of(2030, 6, 16));

        job.expireOverdue();

        assertThat(statusOf(dueYesterday)).isEqualTo(ProjectStatus.EXPIRED);
        assertThat(statusOf(dueToday)).isEqualTo(ProjectStatus.APPROVED);
    }
}
