package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ApplicationDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.*;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.util.IsoTime;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ApplicationService {

    private final ApplicationRepository applicationRepository;
    private final ProjectRepository projectRepository;
    private final ProjectService projectService;
    private final ProjectStateMachine stateMachine;
    private final RowLocks rowLocks;
    private final NotificationService notificationService;

    @Autowired
    public ApplicationService(
            ApplicationRepository applicationRepository,
            ProjectRepository projectRepository,
            ProjectService projectService,
            ProjectStateMachine stateMachine,
            NotificationService notificationService,
            RowLocks rowLocks) {
        this.stateMachine = stateMachine;
        this.rowLocks = rowLocks;
        this.applicationRepository = applicationRepository;
        this.projectRepository = projectRepository;
        this.projectService = projectService;
        this.notificationService = notificationService;
    }

    /** Fails fast (404/409) when the freelancer cannot apply, so callers can skip expensive work such as uploads. */
    @Transactional(readOnly = true)
    public Project requireApplicable(Integer projectId, User freelancer) {
        Project project = projectRepository
                .findById(projectId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project not found"));
        Eligibility eligibility = canApply(project, freelancer);
        if (!eligibility.allowed()) {
            throw refusal(eligibility);
        }
        return project;
    }

    /** Creates an application for the authenticated freelancer. */
    @Transactional
    public Application apply(Integer projectId, User freelancer, String coverLetter, String cvFilePath) {
        Project project = requireApplicable(projectId, freelancer);
        // An accept takes the same lock, so an application either lands before it and is rejected with the others,
        // or after it and is refused here.
        rowLocks.lock(project);
        Eligibility open = openForApplications(project);
        if (!open.allowed()) {
            throw refusal(open);
        }
        Application application = new Application();
        application.setProject(project);
        application.setFreelancer(freelancer);
        application.setApplicationStatus(ApplicationStatus.WAITING);
        application.setCover_letter(coverLetter);
        application.setCreated_at(LocalDateTime.now());
        application.setCvFilePath(cvFilePath);
        try {
            return applicationRepository.saveAndFlush(application);
        } catch (DataIntegrityViolationException e) {
            // Two simultaneous applies: the unique (project, freelancer) constraint decides.
            throw duplicate();
        }
    }

    /** Whether the freelancer may apply to the project now: it is approved and they have not applied yet. */
    @Transactional(readOnly = true)
    public Eligibility canApply(Project project, User freelancer) {
        Eligibility open = openForApplications(project);
        if (!open.allowed()) {
            return open;
        }
        return applicationRepository.existsByProjectAndFreelancer(project, freelancer)
                ? Eligibility.refused(ErrorCode.APPLICATION_DUPLICATE)
                : Eligibility.ok();
    }

    private static Eligibility openForApplications(Project project) {
        return project.getProjectStatus() == ProjectStatus.APPROVED
                ? Eligibility.ok()
                : Eligibility.refused(ErrorCode.PROJECT_WRONG_STATE);
    }

    private static ApiException refusal(Eligibility eligibility) {
        return eligibility.toException(
                eligibility.firstReason() == ErrorCode.APPLICATION_DUPLICATE
                        ? "You have already applied to this project"
                        : "Applications are only accepted while a project is approved");
    }

    private static ApiException duplicate() {
        return new ApiException(
                HttpStatus.CONFLICT, ErrorCode.APPLICATION_DUPLICATE, "You have already applied to this project");
    }

    public List<Application> getApplicationsByClient(User client) {
        return applicationRepository.findByClient(client.getId());
    }

    public List<Application> getApplicationsByFreelancer(User freelancer) {
        return applicationRepository.findByFreelancer(freelancer);
    }

    /** Accepts one application: the project starts, the freelancer is assigned and the other WAITING ones are rejected. */
    @Transactional
    public Application accept(Integer applicationId, User actor) {
        Application application = requireWaiting(applicationId);
        Project project = application.getProject();
        stateMachine.transition(project, ProjectStatus.IN_PROGRESS, actor, null);
        project.setFreelancer(application.getFreelancer());
        projectRepository.saveAndFlush(project); // the @Version check happens here, so a lost race surfaces as 409
        application.setApplicationStatus(ApplicationStatus.APPROVED);
        applicationRepository.save(application);
        for (Application other : applicationRepository.findByProject(project)) {
            if (!other.getId().equals(application.getId())
                    && other.getApplicationStatus() == ApplicationStatus.WAITING) {
                other.setApplicationStatus(ApplicationStatus.REJECTED);
                applicationRepository.save(other);
                notificationService.notify(
                        other.getFreelancer(),
                        NotificationType.APPLICATION_REJECTED,
                        Map.of("projectId", String.valueOf(project.getId()), "projectTitle", project.getTitle()));
            }
        }
        return application;
    }

    /** Whether the actor may accept the application now: it still waits and the project can start. */
    public Eligibility canAccept(Application application, User actor) {
        Eligibility waiting = waiting(application);
        return waiting.allowed()
                ? stateMachine.canTransition(application.getProject(), ProjectStatus.IN_PROGRESS, actor)
                : waiting;
    }

    private static Eligibility waiting(Application application) {
        return application.getApplicationStatus() == ApplicationStatus.WAITING
                ? Eligibility.ok()
                : Eligibility.refused(ErrorCode.APPLICATION_WRONG_STATE);
    }

    @Transactional
    public Application reject(Integer applicationId) {
        Application application = requireWaiting(applicationId);
        application.setApplicationStatus(ApplicationStatus.REJECTED);
        return applicationRepository.save(application);
    }

    private Application requireWaiting(Integer applicationId) {
        Application application = applicationRepository
                .findById(applicationId)
                .orElseThrow(
                        () -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Application not found"));
        // Decisions on one project queue here, project row first and then the application, the same order apply()
        // uses, so they cannot deadlock. The second one sees the first one's outcome.
        rowLocks.lock(application.getProject());
        rowLocks.lock(application);
        Eligibility waiting = waiting(application);
        if (!waiting.allowed()) {
            throw waiting.toException("This application has already been decided");
        }
        return application;
    }

    public Optional<Application> getApplicationById(Integer id) {
        return applicationRepository.findById(id);
    }

    public ApplicationDTO convertToDTO(Application application) {
        ApplicationDTO dto = new ApplicationDTO();
        dto.setId(application.getId());
        dto.setProjectTitle(application.getProject().getTitle());
        dto.setProject_id(application.getProject().getId());
        dto.setProjectStatus(application.getProject().getProjectStatus());
        dto.setCover_letter(application.getCover_letter());
        dto.setApplicationStatus(application.getApplicationStatus());
        dto.setFreelancer(application.getFreelancer().getUsername());
        dto.setFreelancerName(application.getFreelancer().publicName());
        dto.setFreelancerAvatarUrl(
                ProfileMapper.avatarUrl(application.getFreelancer().publicAvatarKey()));
        dto.setCreated_at(IsoTime.format(application.getCreated_at()));
        dto.setCvFilePath(application.getCvFilePath());
        return dto;
    }
}
