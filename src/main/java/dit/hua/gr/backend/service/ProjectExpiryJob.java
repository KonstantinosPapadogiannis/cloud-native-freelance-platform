package dit.hua.gr.backend.service;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.repository.ProjectRepository;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Moves PENDING and APPROVED projects whose deadline has passed, in Greek time, to EXPIRED. */
@Component
public class ProjectExpiryJob {

    private static final Logger log = LoggerFactory.getLogger(ProjectExpiryJob.class);
    // deadlines are calendar days in Greece, whatever zone the server runs in
    private static final ZoneId PLATFORM_ZONE = ZoneId.of("Europe/Athens");

    private final ProjectRepository projects;
    private final ProjectStateMachine stateMachine;
    private final Clock clock;

    public ProjectExpiryJob(ProjectRepository projects, ProjectStateMachine stateMachine, Clock clock) {
        this.projects = projects;
        this.stateMachine = stateMachine;
        this.clock = clock;
    }

    @Scheduled(cron = "${app.expiry.cron:0 0 * * * *}", zone = "Europe/Athens")
    public void expireOverdue() {
        LocalDate today = LocalDate.ofInstant(clock.instant(), PLATFORM_ZONE);
        List<Project> overdue = projects.findByProjectStatusInAndDeadlineBefore(
                List.of(ProjectStatus.PENDING, ProjectStatus.APPROVED), today);
        int expired = 0;
        for (Project project : overdue) {
            try {
                // null actor = the system; the state machine accepts it only for EXPIRED
                stateMachine.transition(project, ProjectStatus.EXPIRED, null, "Deadline passed");
                projects.save(project);
                expired++;
            } catch (RuntimeException e) {
                // e.g. an optimistic lock conflict with a concurrent change; the next run retries
                log.warn("Could not expire project {}: {}", project.getId(), e.getMessage());
            }
        }
        if (expired > 0) {
            log.info("Expired {} overdue project(s)", expired);
        }
    }
}
