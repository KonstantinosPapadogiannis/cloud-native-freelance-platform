package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import java.time.Clock;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Single place that decides which project status changes are legal and who may make them.
 * A {@code null} actor stands for the scheduled expiry job.
 */
@Component
public class ProjectStateMachine {

    private enum Rule {
        ADMIN,
        OWNER,
        OWNER_ADMIN_OR_ASSIGNED,
        JOB
    }

    private final Clock clock;

    public ProjectStateMachine(Clock clock) {
        this.clock = clock;
    }

    public Project transition(Project project, ProjectStatus target, User actor, String reason) {
        ProjectStatus from = project.getProjectStatus();
        Eligibility eligibility = canTransition(project, target, actor);
        if (!eligibility.allowed()) {
            throw eligibility.toException(
                    switch (eligibility.firstReason()) {
                        case PROJECT_WRONG_STATE -> "Cannot move a project from " + from + " to " + target;
                        default -> "You are not allowed to move this project from " + from + " to " + target;
                    });
        }
        Rule rule = ruleFor(from, target);
        if (rule == Rule.ADMIN && (reason == null || reason.isBlank())) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorCode.REASON_REQUIRED,
                    "A reason is required when approving or denying a project");
        }
        project.setProjectStatus(target);
        project.setStatusReason(reason == null || reason.isBlank() ? null : reason.trim());
        project.setStatusChangedAt(clock.instant());
        return project;
    }

    /**
     * Whether the actor may move the project to the target now. The reason an admin must give when approving or
     * denying depends on the request, not on the state, so {@link #transition} still checks it.
     */
    public Eligibility canTransition(Project project, ProjectStatus target, User actor) {
        Rule rule = ruleFor(project.getProjectStatus(), target);
        if (rule == null) {
            return Eligibility.refused(ErrorCode.PROJECT_WRONG_STATE);
        }
        return permits(rule, project, actor) ? Eligibility.ok() : Eligibility.refused(ErrorCode.FORBIDDEN);
    }

    private static Rule ruleFor(ProjectStatus from, ProjectStatus to) {
        return switch (from) {
            case PENDING ->
                switch (to) {
                    case APPROVED, DENIED -> Rule.ADMIN;
                    case EXPIRED -> Rule.JOB;
                    default -> null;
                };
            case DENIED -> to == ProjectStatus.PENDING ? Rule.OWNER : null;
            case APPROVED ->
                switch (to) {
                    case IN_PROGRESS -> Rule.OWNER;
                    case EXPIRED -> Rule.JOB;
                    default -> null;
                };
            case IN_PROGRESS -> to == ProjectStatus.COMPLETED ? Rule.OWNER_ADMIN_OR_ASSIGNED : null;
            case COMPLETED, EXPIRED -> null;
        };
    }

    private static boolean permits(Rule rule, Project project, User actor) {
        if (rule == Rule.JOB) {
            return actor == null;
        }
        if (actor == null) {
            return false;
        }
        boolean admin = actor.getRole() == Role.ADMIN;
        boolean owner = project.getClient() != null
                && Objects.equals(project.getClient().getId(), actor.getId());
        boolean assigned = project.getFreelancer() != null
                && Objects.equals(project.getFreelancer().getId(), actor.getId());
        return switch (rule) {
            case ADMIN -> admin;
            case OWNER -> owner;
            case OWNER_ADMIN_OR_ASSIGNED -> admin || owner || assigned;
            case JOB -> false;
        };
    }
}
