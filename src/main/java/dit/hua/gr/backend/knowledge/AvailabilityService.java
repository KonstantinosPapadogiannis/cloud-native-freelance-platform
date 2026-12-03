package dit.hua.gr.backend.knowledge;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.security.AccessService;
import dit.hua.gr.backend.service.ApplicationService;
import dit.hua.gr.backend.service.ChatThreads;
import dit.hua.gr.backend.service.Eligibility;
import dit.hua.gr.backend.service.ProjectService;
import dit.hua.gr.backend.service.ProjectStateMachine;
import dit.hua.gr.backend.service.ReviewService;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Whether the caller may take an action now, answered by the functions the write endpoints use, in the order the
 * endpoints check: role, then access to the project, then the state.
 */
@Service
public class AvailabilityService {

    public record Availability(boolean allowed, List<String> reasonCodes, String nextStep, List<String> clauseIds) {}

    private final AvailabilityCatalogue catalogue;
    private final ProjectRepository projects;
    private final ApplicationRepository applications;
    private final UserRepository users;
    private final AccessService access;
    private final ProjectService projectService;
    private final ProjectStateMachine stateMachine;
    private final ApplicationService applicationService;
    private final ReviewService reviewService;
    private final ChatThreads chatThreads;

    public AvailabilityService(
            AvailabilityCatalogue catalogue,
            ProjectRepository projects,
            ApplicationRepository applications,
            UserRepository users,
            AccessService access,
            ProjectService projectService,
            ProjectStateMachine stateMachine,
            ApplicationService applicationService,
            ReviewService reviewService,
            ChatThreads chatThreads) {
        this.catalogue = catalogue;
        this.projects = projects;
        this.applications = applications;
        this.users = users;
        this.access = access;
        this.projectService = projectService;
        this.stateMachine = stateMachine;
        this.applicationService = applicationService;
        this.reviewService = reviewService;
        this.chatThreads = chatThreads;
    }

    /**
     * @param target the project id
     * @param freelancer the username of the freelancer a client means, for a conversation or an application
     */
    @Transactional(readOnly = true)
    public Availability check(String action, Integer target, String freelancer, User caller) {
        AvailabilityCatalogue.Action known = catalogue.find(action);
        if (known == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "Unknown action");
        }
        // The role comes first, so nothing about another role's action leaks, not even its clause ids.
        if (!known.roles().contains(caller.getRole())) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, "This action is not for your role");
        }
        Project project = projects.findById(target)
                .filter(p -> concerns(p, caller))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project not found"));
        return answer(known, eligibility(action, project, freelancer, caller));
    }

    /** A project the caller can see or has had a part in. Any other answers like a missing one. */
    private boolean concerns(Project project, User caller) {
        return access.canViewProject(project.getId().longValue())
                || applications.findByProjectAndFreelancer(project, caller).isPresent();
    }

    private Eligibility eligibility(String action, Project project, String freelancer, User caller) {
        long id = project.getId();
        return switch (action) {
            case "client.project.edit" -> projectService.canUpdate(project, caller);
            case "client.project.delete" -> projectService.canDelete(project, caller);
            case "client.project.complete", "freelancer.project.complete" ->
                stateMachine.canTransition(project, ProjectStatus.COMPLETED, caller);
            case "admin.project.approve" -> stateMachine.canTransition(project, ProjectStatus.APPROVED, caller);
            case "admin.project.deny" -> stateMachine.canTransition(project, ProjectStatus.DENIED, caller);
            case "client.application.accept" -> canAccept(project, freelancer, caller);
            case "freelancer.application.submit" -> applicationService.canApply(project, caller);
            case "client.review.post", "freelancer.review.post" ->
                access.isChatParticipant(id)
                        ? reviewService.canReview(project, caller)
                        : Eligibility.refused(ErrorCode.FORBIDDEN);
            case "client.chat.send", "freelancer.chat.send" -> chatThreads.canOpen(project, freelancer, caller);
            default -> throw new IllegalStateException("availability.yml names an action without a check: " + action);
        };
    }

    private Eligibility canAccept(Project project, String freelancer, User caller) {
        if (project.getClient() == null || !project.getClient().getId().equals(caller.getId())) {
            return Eligibility.refused(ErrorCode.FORBIDDEN);
        }
        List<Application> candidates = freelancer == null
                ? applications.findByProject(project)
                : users.findByUsername(freelancer)
                        .flatMap(f -> applications.findByProjectAndFreelancer(project, f))
                        .map(List::of)
                        .orElse(List.of());
        return candidates.stream()
                .map(application -> applicationService.canAccept(application, caller))
                // Any application that can be accepted wins; otherwise the first refusal explains.
                .reduce((first, next) -> first.allowed() || !next.allowed() ? first : next)
                .orElseGet(() -> Eligibility.refused(ErrorCode.APPLICATION_WRONG_STATE));
    }

    private static Availability answer(AvailabilityCatalogue.Action action, Eligibility eligibility) {
        if (eligibility.allowed()) {
            return new Availability(true, List.of(), action.nextStep(), action.clauses());
        }
        AvailabilityCatalogue.Reason reason =
                action.reasons().get(eligibility.firstReason().name());
        return new Availability(
                false, eligibility.reasons().stream().map(Enum::name).toList(), reason.nextStep(), reason.clauses());
    }
}
