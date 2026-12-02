package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.PostProjectDTO;
import dit.hua.gr.backend.dto.ProjectDetailDTO;
import dit.hua.gr.backend.dto.ProjectRequest;
import dit.hua.gr.backend.dto.ProjectResponseDTO;
import dit.hua.gr.backend.dto.ProjectUpdateRequest;
import dit.hua.gr.backend.dto.ReasonRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.NotificationService;
import dit.hua.gr.backend.service.ProfileMapper;
import dit.hua.gr.backend.service.ProjectMapper;
import dit.hua.gr.backend.service.ProjectService;
import dit.hua.gr.backend.service.UserService;
import dit.hua.gr.backend.util.IsoTime;
import jakarta.validation.Valid;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/project")
public class ProjectController {

    private final ProjectService projectService;
    private final UserService userService;
    private final NotificationService notificationService;

    private final ProjectMapper mapper;

    public ProjectController(
            ProjectService projectService,
            UserService userService,
            NotificationService notificationService,
            ProjectMapper mapper) {
        this.mapper = mapper;
        this.projectService = projectService;
        this.userService = userService;
        this.notificationService = notificationService;
    }

    private User currentUser(Authentication authentication) {
        return userService
                .findUserByUsername(authentication.getName())
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
    }

    // The owner is the caller, never a field of the request.
    @PreAuthorize("hasRole('CLIENT')")
    @PostMapping("/post")
    public ResponseEntity<ProjectResponseDTO> postProject(
            Authentication authentication, @Valid @RequestBody ProjectRequest request) {
        Project saved = projectService.create(currentUser(authentication), request);
        return ResponseEntity.ok(new ProjectResponseDTO(
                        saved.getId(),
                        saved.getTitle(),
                        saved.getDescription(),
                        saved.getBudget(),
                        saved.getDeadline(),
                        saved.getClient().getUsername(),
                        saved.getProjectStatus(),
                        IsoTime.format(saved.getCreated_at()),
                        ProfileMapper.avatarUrl(saved.getImageKey()))
                .withClient(saved.getClient()));
    }

    @PreAuthorize("@access.canViewProject(#id)")
    @GetMapping("/id/{id}")
    public ResponseEntity<ProjectDetailDTO> getProjectById(@PathVariable Integer id) {
        return ResponseEntity.ok(mapper.toDetail(projectService.requireProject(id)));
    }

    @PreAuthorize("hasRole('FREELANCER')")
    @GetMapping("/title/{title}")
    public ResponseEntity<List<ProjectResponseDTO>> getProjectsByTitle(
            Authentication authentication, @PathVariable String title) {
        List<ProjectResponseDTO> projectDTOs =
                projectService.searchVisibleTo(currentUser(authentication), title).stream()
                        .map(project -> new ProjectResponseDTO(
                                        project.getId(),
                                        project.getTitle(),
                                        project.getDescription(),
                                        project.getBudget(),
                                        project.getDeadline(),
                                        project.getClient().getUsername(),
                                        project.getProjectStatus(),
                                        IsoTime.format(project.getCreated_at()),
                                        ProfileMapper.avatarUrl(project.getImageKey()))
                                .withClient(project.getClient()))
                        .toList();
        return ResponseEntity.ok(projectDTOs);
    }

    @GetMapping("/allProjects")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<ProjectResponseDTO>> getAllProjects() {
        List<Project> projects = projectService.findAllProjects();

        List<ProjectResponseDTO> projectResponseDTOs = projects.stream()
                .map(project -> new ProjectResponseDTO(
                                project.getId(),
                                project.getTitle(),
                                project.getDescription(),
                                project.getBudget(),
                                project.getDeadline(),
                                project.getClient().getUsername(),
                                project.getProjectStatus(),
                                IsoTime.format(project.getCreated_at()),
                                ProfileMapper.avatarUrl(project.getImageKey()))
                        .withClient(project.getClient()))
                .collect(Collectors.toList());

        return ResponseEntity.ok(projectResponseDTOs);
    }

    @GetMapping("/available")
    @PreAuthorize("hasRole('FREELANCER')")
    public ResponseEntity<List<PostProjectDTO>> getAvailableProjects() {
        List<Project> projects = projectService.findAvailableProjects();

        List<PostProjectDTO> projectDTOs = projects.stream()
                .map(project -> new PostProjectDTO(
                                project.getId(),
                                project.getTitle(),
                                project.getDescription(),
                                project.getBudget(),
                                project.getDeadline(),
                                project.getClient().getUsername(),
                                project.getProjectStatus(),
                                ProfileMapper.avatarUrl(project.getImageKey()))
                        .withClient(project.getClient()))
                .collect(Collectors.toList());

        return ResponseEntity.ok(projectDTOs);
    }

    @GetMapping("/my-projects")
    @PreAuthorize("hasRole('CLIENT') or hasRole('ADMIN')")
    public ResponseEntity<List<ProjectResponseDTO>> getProjectsByClient(Authentication authentication) {
        String username = authentication.getName();
        User client = userService
                .findUserByUsername(username)
                .orElseThrow(() -> new IllegalArgumentException("Client not found with username: " + username));
        List<Project> projects = projectService.findProjectsByClient(client);
        List<ProjectResponseDTO> dto = projects.stream()
                .map(project -> {
                    ProjectResponseDTO response = new ProjectResponseDTO(
                                    project.getId(),
                                    project.getTitle(),
                                    project.getDescription(),
                                    project.getBudget(),
                                    project.getDeadline(),
                                    project.getClient().getUsername(),
                                    project.getProjectStatus(),
                                    IsoTime.format(project.getCreated_at()),
                                    ProfileMapper.avatarUrl(project.getImageKey()))
                            .withClient(project.getClient());
                    response.setStatusReason(project.getStatusReason());
                    return response;
                })
                .toList();
        return ResponseEntity.ok(dto);
    }

    @GetMapping("/freelancer/my-projects")
    @PreAuthorize("hasRole('FREELANCER') or hasRole('ADMIN')")
    public ResponseEntity<List<ProjectResponseDTO>> getProjectsByFreelancer(Authentication authentication) {
        String username = authentication.getName();
        List<Project> projects = projectService.findProjectsByFreelancer(username);
        List<ProjectResponseDTO> dto = projects.stream()
                .map(project -> new ProjectResponseDTO(
                                project.getId(),
                                project.getTitle(),
                                project.getDescription(),
                                project.getBudget(),
                                project.getDeadline(),
                                project.getClient().getUsername(),
                                project.getProjectStatus(),
                                IsoTime.format(project.getCreated_at()),
                                ProfileMapper.avatarUrl(project.getImageKey()))
                        .withClient(project.getClient()))
                .toList();
        return ResponseEntity.ok(dto);
    }

    @PreAuthorize("hasAnyRole('ADMIN', 'CLIENT', 'FREELANCER')")
    @PutMapping("/{id}/complete")
    public ResponseEntity<ProjectDetailDTO> markProjectAsCompleted(
            Authentication authentication, @PathVariable Integer id) {
        User actor = currentUser(authentication);
        Project project = projectService.complete(id, actor);

        // Tell the other party: the client when the freelancer or an admin completed it, otherwise the freelancer.
        User recipient = project.getClient();
        if (actor.getId().equals(recipient.getId()) && project.getFreelancer() != null) {
            recipient = project.getFreelancer();
        }
        notificationService.notify(
                recipient,
                NotificationType.PROJECT_COMPLETED,
                Map.of("projectId", String.valueOf(project.getId()), "projectTitle", project.getTitle()));
        return ResponseEntity.ok(mapper.toDetail(project));
    }

    @PutMapping("/{id}/approve")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProjectDetailDTO> approveProject(
            Authentication authentication, @PathVariable Integer id, @Valid @RequestBody ReasonRequest body) {
        Project project = projectService.approve(id, currentUser(authentication), body.reason());
        return ResponseEntity.ok(mapper.toDetail(project));
    }

    @PutMapping("/{id}/deny")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ProjectDetailDTO> rejectProject(
            Authentication authentication, @PathVariable Integer id, @Valid @RequestBody ReasonRequest body) {
        Project project = projectService.deny(id, currentUser(authentication), body.reason());
        return ResponseEntity.ok(mapper.toDetail(project));
    }

    // Edit a project: the owning client (PENDING or DENIED only) or an admin.
    @PreAuthorize("hasRole('ADMIN') or hasRole('CLIENT')")
    @PutMapping("/{id}")
    public ResponseEntity<ProjectDetailDTO> updateProject(
            Authentication authentication, @PathVariable Integer id, @Valid @RequestBody ProjectUpdateRequest request) {
        Project project = projectService.update(id, request, currentUser(authentication));
        return ResponseEntity.ok(mapper.toDetail(project));
    }

    // Cover image: the owning client only, in any status except COMPLETED.
    @PreAuthorize("hasRole('CLIENT')")
    @PostMapping(value = "/{id}/image", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ProjectDetailDTO> setProjectImage(
            Authentication authentication, @PathVariable Integer id, @RequestParam("image") MultipartFile image) {
        return ResponseEntity.ok(mapper.toDetail(projectService.setImage(id, currentUser(authentication), image)));
    }

    @PreAuthorize("hasRole('CLIENT')")
    @DeleteMapping("/{id}/image")
    public ResponseEntity<ProjectDetailDTO> removeProjectImage(
            Authentication authentication, @PathVariable Integer id) {
        return ResponseEntity.ok(mapper.toDetail(projectService.removeImage(id, currentUser(authentication))));
    }

    // Delete a project: the owning client or an admin.
    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN') or hasRole('CLIENT')")
    public ResponseEntity<Void> deleteProject(Authentication authentication, @PathVariable Integer id) {
        projectService.delete(id, currentUser(authentication));
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/client/stats")
    @PreAuthorize("hasRole('CLIENT')")
    public ResponseEntity<Map<String, Object>> getClientStats(Authentication authentication) {
        String username = authentication.getName();
        User client = userService
                .findUserByUsername(username)
                .orElseThrow(() -> new IllegalArgumentException("Client not found with username: " + username));

        List<Project> clientProjects = projectService.findProjectsByClient(client);

        long activeProjects = clientProjects.stream()
                .filter(p -> p.getProjectStatus() == ProjectStatus.PENDING
                        || p.getProjectStatus() == ProjectStatus.APPROVED
                        || p.getProjectStatus() == ProjectStatus.IN_PROGRESS)
                .count();

        long completedProjects = clientProjects.stream()
                .filter(p -> p.getProjectStatus() == ProjectStatus.COMPLETED)
                .count();

        long pendingApplications = 0;
        for (Project project : clientProjects) {
            pendingApplications += project.getApplications().stream()
                    .filter(app -> app.getApplicationStatus() == ApplicationStatus.WAITING)
                    .count();
        }

        Map<String, Object> stats = new HashMap<>();
        stats.put("activeProjects", activeProjects);
        stats.put("completedProjects", completedProjects);
        stats.put("pendingApplications", pendingApplications);

        return ResponseEntity.ok(stats);
    }
}
