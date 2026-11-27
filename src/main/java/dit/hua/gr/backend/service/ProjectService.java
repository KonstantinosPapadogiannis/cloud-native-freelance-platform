//ProjectService.java

package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ProjectRequest;
import dit.hua.gr.backend.dto.ProjectUpdateRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ProjectRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ReportRepository;
import java.util.Map;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

@Service
public class ProjectService {

    private final ProjectRepository projectRepository;
    private final UserService userService;
    private final ProjectStateMachine stateMachine;
    private final NotificationService notificationService;
    private final MinioService minio;

    private final ChatMessageRepository chatMessages;
    private final ReportRepository reports;

    @Autowired
    public ProjectService(ProjectRepository projectRepository, UserService userService,
                          ProjectStateMachine stateMachine, NotificationService notificationService,
                          MinioService minio, ChatMessageRepository chatMessages, ReportRepository reports) {
        this.chatMessages = chatMessages;
        this.reports = reports;
        this.minio = minio;
        this.projectRepository = projectRepository;
        this.userService = userService;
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
        notificationService.notifyAdmins(NotificationType.PROJECT_SUBMITTED,
                Map.of("projectId", String.valueOf(saved.getId()), "projectTitle", saved.getTitle(),
                        "username", client.getUsername()));
        return saved;
    }

    public Project requireProject(Integer id) {
        return projectRepository.findById(id).orElseThrow(() ->
                new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project " + id + " not found"));
    }

    @Transactional
    public Project approve(Integer id, User actor, String reason) {
        return decided(stateMachine.transition(requireProject(id), ProjectStatus.APPROVED, actor, reason),
                NotificationType.PROJECT_APPROVED, reason);
    }

    @Transactional
    public Project complete(Integer id, User actor) {
        return projectRepository.save(
                stateMachine.transition(requireProject(id), ProjectStatus.COMPLETED, actor, null));
    }

    @Transactional
    public Project deny(Integer id, User actor, String reason) {
        return decided(stateMachine.transition(requireProject(id), ProjectStatus.DENIED, actor, reason),
                NotificationType.PROJECT_DENIED, reason);
    }

    private Project decided(Project transitioned, NotificationType type, String reason) {
        Project saved = projectRepository.save(transitioned);
        notificationService.notify(saved.getClient(), type,
                Map.of("projectId", String.valueOf(saved.getId()), "projectTitle", saved.getTitle(),
                        "reason", reason == null ? "" : reason));
        return saved;
    }

    /**
     * Edits the content fields. The owning client may edit only PENDING or DENIED projects, and
     * editing a DENIED one sends it back to PENDING. An admin may edit any project without a status change.
     */
    @Transactional
    public Project update(Integer id, ProjectUpdateRequest request, User actor) {
        Project project = requireProject(id);
        boolean admin = actor.getRole() == Role.ADMIN;
        if (!admin) {
            requireOwner(project, actor);
            ProjectStatus status = project.getProjectStatus();
            if (status != ProjectStatus.PENDING && status != ProjectStatus.DENIED) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PROJECT_WRONG_STATE,
                        "A project in state " + status + " can no longer be edited");
            }
            if (status == ProjectStatus.DENIED) {
                stateMachine.transition(project, ProjectStatus.PENDING, actor, null);
            }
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
        if (actor.getRole() != Role.ADMIN) {
            requireOwner(project, actor);
            ProjectStatus status = project.getProjectStatus();
            boolean deletable = status == ProjectStatus.PENDING || status == ProjectStatus.DENIED
                    || (status == ProjectStatus.APPROVED && project.getFreelancer() == null);
            if (!deletable) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PROJECT_WRONG_STATE,
                        "A project in state " + status + " can no longer be deleted");
            }
        }
        // Messages and reports are a record shared with other people; they outlive an admin's cleanup.
        if (chatMessages.existsByProject(project) || reports.existsByProject(project)) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PROJECT_WRONG_STATE,
                    "A project with messages or reports can no longer be deleted");
        }
        String imageKey = project.getImageKey();
        projectRepository.delete(project);
        deleteQuietly(imageKey);
    }

    /** Sets the cover image of a project. Only the owning client, and never once the project is COMPLETED. */
    @Transactional
    public Project setImage(Integer id, User actor, MultipartFile file) {
        Project project = requireImageEditable(id, actor);
        String old = project.getImageKey();
        project.setImageKey(minio.uploadPublicImage(file));
        Project saved = projectRepository.save(project);
        deleteQuietly(old);
        return saved;
    }

    @Transactional
    public Project removeImage(Integer id, User actor) {
        Project project = requireImageEditable(id, actor);
        String old = project.getImageKey();
        project.setImageKey(null);
        Project saved = projectRepository.save(project);
        deleteQuietly(old);
        return saved;
    }

    private Project requireImageEditable(Integer id, User actor) {
        Project project = requireProject(id);
        requireOwner(project, actor);
        if (project.getProjectStatus() == ProjectStatus.COMPLETED) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PROJECT_WRONG_STATE,
                    "The image of a completed project can no longer be changed");
        }
        return project;
    }

    private void deleteQuietly(String key) {
        if (key != null) {
            try {
                minio.deleteFile(key);
            } catch (RuntimeException ignored) {
                // an orphaned object is harmless; the database row is the source of truth
            }
        }
    }

    private static void requireOwner(Project project, User actor) {
        if (project.getClient() == null || !Objects.equals(project.getClient().getId(), actor.getId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.NOT_PROJECT_OWNER,
                    "Only the client who posted the project can do this");
        }
    }

    /** Title search for freelancers: approved projects, plus ones they applied to or were assigned. */
    @Transactional(readOnly = true)
    public List<Project> searchVisibleTo(User freelancer, String title) {
        return projectRepository.findByTitleContainingIgnoreCase(title).stream()
                .filter(p -> p.getProjectStatus() == ProjectStatus.APPROVED
                        || (p.getFreelancer() != null && Objects.equals(p.getFreelancer().getId(), freelancer.getId()))
                        || (p.getApplications() != null && p.getApplications().stream().anyMatch(a ->
                                a.getFreelancer() != null && Objects.equals(a.getFreelancer().getId(), freelancer.getId()))))
                .toList();
    }

    public List<Project> findAvailableProjects() {
        return projectRepository.findByProjectStatus(ProjectStatus.APPROVED);
    }

    // Δημιουργία ή αποθήκευση ενός έργου
    public Project saveProject(Project project) {
        return projectRepository.save(project);
    }

    // Εύρεση έργου με βάση το ID
    public Optional<Project> findProjectById(Integer id) {
        return projectRepository.findById(id);
    }

    // Εύρεση όλων των έργων
    public List<Project> findAllProjects() {
        return projectRepository.findAllProjects();
    }

    public List<Project> findProjectsByFreelancer(String freelancer_username){
        User freelancer = userService.findUserByUsername(freelancer_username)
                .orElseThrow(() -> new RuntimeException("Freelancer not found with username: " + freelancer_username));
        return projectRepository.findProjectsByFreelancer(freelancer);
    }

    public List<Project> findProjectsByClient(User client) {
        return projectRepository.findByClient(client);
    }

    public List<Project> findProjectsByTitleContaining(String title) {
        return projectRepository.findByTitleContainingIgnoreCase(title);
    }

    public Project updateProjectStatus(Integer projectId, ProjectStatus status) {
        Optional<Project> projectOptional = projectRepository.findById(projectId);
        if (projectOptional.isPresent()) {
            Project project = projectOptional.get();
            project.setProjectStatus(status);
            projectRepository.save(project);
            return project;
        }
        throw new IllegalArgumentException("Project with id " + projectId + " not found");
    }
}
