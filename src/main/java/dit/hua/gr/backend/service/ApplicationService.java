//ApplicationService.java

package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ApplicationDTO;
import dit.hua.gr.backend.model.*;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import org.springframework.beans.factory.annotation.Autowired;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.util.IsoTime;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.Map;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
public class ApplicationService {

    private final ApplicationRepository applicationRepository;
    private final ProjectRepository projectRepository;
    private final UserService userService;
    private final ProjectService projectService;
    private final ProjectStateMachine stateMachine;
    private final RowLocks rowLocks;
    private final NotificationService notificationService;

    @Autowired
    public ApplicationService(ApplicationRepository applicationRepository, ProjectRepository projectRepository,
            UserService userService, ProjectService projectService, ProjectStateMachine stateMachine,
            NotificationService notificationService, RowLocks rowLocks) {
        this.stateMachine = stateMachine;
        this.rowLocks = rowLocks;
        this.applicationRepository = applicationRepository;
        this.projectRepository = projectRepository;
        this.userService = userService;
        this.projectService = projectService;
        this.notificationService = notificationService;
    }

    /** Fails fast (404/409) when the freelancer cannot apply, so callers can skip expensive work such as uploads. */
    @Transactional(readOnly = true)
    public Project requireApplicable(Integer projectId, User freelancer) {
        Project project = projectRepository.findById(projectId).orElseThrow(() ->
                new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project not found"));
        requireOpen(project);
        if (applicationRepository.existsByProjectAndFreelancer(project, freelancer)) {
            throw duplicate();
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
        requireOpen(project);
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

    private static void requireOpen(Project project) {
        if (project.getProjectStatus() != ProjectStatus.APPROVED) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PROJECT_WRONG_STATE,
                    "Applications are only accepted while a project is approved");
        }
    }

    private static ApiException duplicate() {
        return new ApiException(HttpStatus.CONFLICT, ErrorCode.APPLICATION_DUPLICATE,
                "You have already applied to this project");
    }

    public List<Application> getApplicationsByClient(User client) {
        User user = userService.findUserByUsername(client.getUsername())
                .orElseThrow(() -> new RuntimeException("Client not found with username: " + client.getUsername()));
        Integer clientId = user.getId();

        return applicationRepository.findByClient(clientId);
    }

    // Εύρεση αιτήσεων που έχει υποβάλει συγκεκριμένος freelancer
    public List<Application> getApplicationsByFreelancer(User freelancer) {
        return applicationRepository.findByFreelancer(freelancer);
    }

    // public List<Application> getProjectsByFreelancer(User freelancer){
    // List<ProjectStatus> statuses = new ArrayList<>();
    // statuses.add(ProjectStatus.IN_PROGRESS);
    // statuses.add(ProjectStatus.EXPIRED);
    // statuses.add(ProjectStatus.COMPLETED);
    // return applicationRepository.findAcceptedApplicationsByFreelancer(freelancer,
    // statuses);
    //
    //
    // }

    // Εύρεση αιτήσεων για συγκεκριμένο project
    public List<Application> getApplicationsByProject(Project project) {
        return applicationRepository.findByProject(project);
    }

    // Εύρεση αιτήσεων με συγκεκριμένη κατάσταση
    public List<Application> getApplicationsByStatus(ApplicationStatus status) {
        return applicationRepository.findByApplicationStatus(status);
    }

    // Εύρεση αίτησης με βάση το project και τον freelancer
    public Optional<Application> getApplicationByProjectAndFreelancer(Project project, User freelancer) {
        return applicationRepository.findByProjectAndFreelancer(project, freelancer);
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
                notificationService.notify(other.getFreelancer(), NotificationType.APPLICATION_REJECTED,
                        Map.of("projectId", String.valueOf(project.getId()), "projectTitle", project.getTitle()));
            }
        }
        return application;
    }

    @Transactional
    public Application reject(Integer applicationId) {
        Application application = requireWaiting(applicationId);
        application.setApplicationStatus(ApplicationStatus.REJECTED);
        return applicationRepository.save(application);
    }

    private Application requireWaiting(Integer applicationId) {
        Application application = applicationRepository.findById(applicationId).orElseThrow(() ->
                new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Application not found"));
        // Decisions on one project queue here, project row first and then the application, the same order apply()
        // uses, so they cannot deadlock. The second one sees the first one's outcome.
        rowLocks.lock(application.getProject());
        rowLocks.lock(application);
        if (application.getApplicationStatus() != ApplicationStatus.WAITING) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.APPLICATION_WRONG_STATE,
                    "This application has already been decided");
        }
        return application;
    }

    // Διαγραφή αίτησης
    public void deleteApplication(Integer applicationId) {
        if (applicationRepository.existsById(applicationId)) {
            applicationRepository.deleteById(applicationId);
        } else {
            throw new RuntimeException("Application not found with ID: " + applicationId);
        }
    }

    // Εύρεση αίτησης με βάση το ID
    public Optional<Application> getApplicationById(Integer id) {
        return applicationRepository.findById(id);
    }

    // Μετατροπή Application σε ApplicationDTO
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
        dto.setFreelancerAvatarUrl(ProfileMapper.avatarUrl(application.getFreelancer().publicAvatarKey()));
        dto.setCreated_at(IsoTime.format(application.getCreated_at()));
        dto.setCvFilePath(application.getCvFilePath());
        return dto;
    }
}
