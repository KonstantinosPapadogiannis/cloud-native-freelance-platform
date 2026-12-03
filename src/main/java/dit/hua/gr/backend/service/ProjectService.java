package dit.hua.gr.backend.service;

import dit.hua.gr.backend.config.ClockConfig;
import dit.hua.gr.backend.dto.ProjectRequest;
import dit.hua.gr.backend.dto.ProjectUpdateRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.ReportRepository;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Stream;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
public class ProjectService {

    private static final String ONLY_OWNER = "Only the client who posted the project can do this";

    private final ProjectRepository projectRepository;
    private final ProjectStateMachine stateMachine;
    private final NotificationService notificationService;
    private final MinioService minio;

    private final ChatMessageRepository chatMessages;
    private final ReportRepository reports;
    private final Clock clock;

    @Autowired
    public ProjectService(
            ProjectRepository projectRepository,
            ProjectStateMachine stateMachine,
            NotificationService notificationService,
            MinioService minio,
            ChatMessageRepository chatMessages,
            ReportRepository reports,
            Clock clock) {
        this.clock = clock;
        this.chatMessages = chatMessages;
        this.reports = reports;
        this.minio = minio;
        this.projectRepository = projectRepository;
        this.stateMachine = stateMachine;
        this.notificationService = notificationService;
    }

    @Transactional
    public Project create(User client, ProjectRequest request) {
        Project project = new Project();
        project.setClient(client);
        project.setTitle(request.title().trim());
        project.setDescription(request.description());
        project.setBudget(request.budget());
        project.setDeadline(request.deadline());
        Project saved = projectRepository.save(project);
        notificationService.notifyAdmins(
                NotificationType.PROJECT_SUBMITTED,
                Map.of(
                        "projectId",
                        String.valueOf(saved.getId()),
                        "projectTitle",
                        saved.getTitle(),
                        "username",
                        client.getUsername()));
        return saved;
    }

    public Project requireProject(Integer id) {
        return projectRepository
                .findById(id)
                .orElseThrow(() ->
                        new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project " + id + " not found"));
    }

    @Transactional
    public Project approve(Integer id, User actor, String reason) {
        return decided(
                stateMachine.transition(requireProject(id), ProjectStatus.APPROVED, actor, reason),
                NotificationType.PROJECT_APPROVED,
                reason);
    }

    @Transactional
    public Project complete(Integer id, User actor) {
        return projectRepository.save(
                stateMachine.transition(requireProject(id), ProjectStatus.COMPLETED, actor, null));
    }

    @Transactional
    public Project deny(Integer id, User actor, String reason) {
        return decided(
                stateMachine.transition(requireProject(id), ProjectStatus.DENIED, actor, reason),
                NotificationType.PROJECT_DENIED,
                reason);
    }

    private Project decided(Project transitioned, NotificationType type, String reason) {
        Project saved = projectRepository.save(transitioned);
        notificationService.notify(
                saved.getClient(),
                type,
                Map.of(
                        "projectId",
                        String.valueOf(saved.getId()),
                        "projectTitle",
                        saved.getTitle(),
                        "reason",
                        reason == null ? "" : reason));
        return saved;
    }

    /**
     * Whether the actor may edit the content fields now: the owning client only while PENDING or DENIED, an admin
     * any project that is not over.
     */
    public Eligibility canUpdate(Project project, User actor) {
        ProjectStatus status = project.getProjectStatus();
        if (actor.getRole() != Role.ADMIN) {
            if (!owns(project, actor)) {
                return Eligibility.refused(ErrorCode.NOT_PROJECT_OWNER);
            }
            return status == ProjectStatus.PENDING || status == ProjectStatus.DENIED
                    ? Eligibility.ok()
                    : Eligibility.refused(ErrorCode.PROJECT_WRONG_STATE);
        }
        // Changing the budget or deadline of finished work would rewrite its history.
        return status == ProjectStatus.COMPLETED || status == ProjectStatus.EXPIRED
                ? Eligibility.refused(ErrorCode.PROJECT_WRONG_STATE)
                : Eligibility.ok();
    }

    /** Whether the actor may delete the project now. */
    @Transactional(readOnly = true)
    public Eligibility canDelete(Project project, User actor) {
        boolean admin = actor.getRole() == Role.ADMIN;
        // Ownership first, so a stranger never learns whether the project has a history.
        if (!admin && !owns(project, actor)) {
            return Eligibility.refused(ErrorCode.NOT_PROJECT_OWNER);
        }
        // Shared work, messages and reports are a record other people rely on, and the reviews of a
        // completed project would go with it (cascade), so nobody deletes a project that has any of them.
        ProjectStatus status = project.getProjectStatus();
        if (status == ProjectStatus.IN_PROGRESS
                || status == ProjectStatus.COMPLETED
                || chatMessages.existsByProject(project)
                || reports.existsByProject(project)) {
            return Eligibility.refused(ErrorCode.PROJECT_IN_USE);
        }
        boolean deletable = admin
                || status == ProjectStatus.PENDING
                || status == ProjectStatus.DENIED
                || (status == ProjectStatus.APPROVED && project.getFreelancer() == null);
        return deletable ? Eligibility.ok() : Eligibility.refused(ErrorCode.PROJECT_WRONG_STATE);
    }

    /**
     * Edits the content fields. The owning client may edit only PENDING or DENIED projects, and
     * editing a DENIED one sends it back to PENDING. An admin may edit any project that is not over
     * (COMPLETED or EXPIRED), without a status change.
     */
    @Transactional
    public Project update(Integer id, ProjectUpdateRequest request, User actor) {
        Project project = requireProject(id);
        Eligibility eligibility = canUpdate(project, actor);
        if (!eligibility.allowed()) {
            throw eligibility.toException(
                    eligibility.firstReason() == ErrorCode.NOT_PROJECT_OWNER
                            ? ONLY_OWNER
                            : "A project in state " + project.getProjectStatus() + " can no longer be edited");
        }
        boolean admin = actor.getRole() == Role.ADMIN;
        if (!admin && project.getProjectStatus() == ProjectStatus.DENIED) {
            stateMachine.transition(project, ProjectStatus.PENDING, actor, null);
        }
        // An admin may keep a deadline that has passed, to fix other fields of work already under way.
        boolean keptAsIs = admin && request.deadline().equals(project.getDeadline());
        if (!keptAsIs && request.deadline().isBefore(LocalDate.ofInstant(clock.instant(), ClockConfig.PLATFORM_ZONE))) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "Deadline cannot be in the past");
        }
        project.setTitle(request.title().trim());
        project.setDescription(request.description());
        project.setBudget(request.budget());
        project.setDeadline(request.deadline());
        return projectRepository.save(project);
    }

    @Transactional
    public void delete(Integer id, User actor) {
        Project project = requireProject(id);
        Eligibility eligibility = canDelete(project, actor);
        if (!eligibility.allowed()) {
            throw eligibility.toException(
                    switch (eligibility.firstReason()) {
                        case NOT_PROJECT_OWNER -> ONLY_OWNER;
                        case PROJECT_IN_USE -> "A project with work, messages or reports can no longer be deleted";
                        default -> "A project in state " + project.getProjectStatus() + " can no longer be deleted";
                    });
        }
        List<String> objectKeys = Stream.concat(
                        Stream.of(project.getImageKey()),
                        project.getApplications().stream().map(Application::getCvFilePath))
                .toList();
        projectRepository.delete(project);
        // The objects go only once the rows are really gone.
        minio.deleteAfterCommit(objectKeys);
    }

    /** Sets the cover image of a project. Only the owning client, and never once the project is COMPLETED. */
    @Transactional
    public Project setImage(Integer id, User actor, MultipartFile file) {
        Project project = requireImageEditable(id, actor);
        String old = project.getImageKey();
        project.setImageKey(minio.uploadPublicImage(file));
        Project saved = projectRepository.save(project);
        minio.deleteAfterCommit(Collections.singletonList(old));
        return saved;
    }

    @Transactional
    public Project removeImage(Integer id, User actor) {
        Project project = requireImageEditable(id, actor);
        String old = project.getImageKey();
        project.setImageKey(null);
        Project saved = projectRepository.save(project);
        minio.deleteAfterCommit(Collections.singletonList(old));
        return saved;
    }

    private Project requireImageEditable(Integer id, User actor) {
        Project project = requireProject(id);
        requireOwner(project, actor);
        if (project.getProjectStatus() == ProjectStatus.COMPLETED) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorCode.PROJECT_WRONG_STATE,
                    "The image of a completed project can no longer be changed");
        }
        return project;
    }

    private static boolean owns(Project project, User actor) {
        return project.getClient() != null && Objects.equals(project.getClient().getId(), actor.getId());
    }

    private static void requireOwner(Project project, User actor) {
        if (!owns(project, actor)) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.NOT_PROJECT_OWNER, ONLY_OWNER);
        }
    }

    /** Title search for freelancers: approved projects, plus ones they applied to or were assigned. */
    @Transactional(readOnly = true)
    public List<Project> searchVisibleTo(User freelancer, String title) {
        return projectRepository.findByTitleContainingIgnoreCase(title).stream()
                .filter(p -> p.getProjectStatus() == ProjectStatus.APPROVED
                        || (p.getFreelancer() != null
                                && Objects.equals(p.getFreelancer().getId(), freelancer.getId()))
                        || (p.getApplications() != null
                                && p.getApplications().stream()
                                        .anyMatch(a -> a.getFreelancer() != null
                                                && Objects.equals(
                                                        a.getFreelancer().getId(), freelancer.getId()))))
                .toList();
    }

    public List<Project> findAvailableProjects() {
        return projectRepository.findByProjectStatus(ProjectStatus.APPROVED);
    }

    public List<Project> findAllProjects() {
        return projectRepository.findAllProjects();
    }

    public List<Project> findProjectsByFreelancer(User freelancer) {
        return projectRepository.findProjectsByFreelancer(freelancer);
    }

    public List<Project> findProjectsByClient(User client) {
        return projectRepository.findByClient(client);
    }
}
