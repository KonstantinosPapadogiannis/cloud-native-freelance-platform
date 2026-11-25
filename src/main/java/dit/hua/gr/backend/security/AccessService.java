package dit.hua.gr.backend.security;

import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.util.Objects;
import java.util.Optional;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Ownership checks for {@code @PreAuthorize("@access.xxx(#id)")}. Every method reads the caller
 * from the {@link SecurityContextHolder} and answers false for anonymous callers or unknown ids.
 */
@Service("access")
@Transactional(readOnly = true)
public class AccessService {

    private final ProjectRepository projects;
    private final ApplicationRepository applications;
    private final UserRepository users;

    public AccessService(ProjectRepository projects, ApplicationRepository applications, UserRepository users) {
        this.projects = projects;
        this.applications = applications;
        this.users = users;
    }

    public boolean isProjectOwner(Long projectId) {
        return currentUser().flatMap(u -> findProject(projectId).map(p -> isClientOf(p, u))).orElse(false);
    }

    public boolean isApplicant(Long applicationId) {
        return currentUser().flatMap(u -> findApplication(applicationId)
                .map(a -> isFreelancerOf(a, u))).orElse(false);
    }

    /** The client who owns the project the application was made to. */
    public boolean isProjectOwnerOfApplication(Long applicationId) {
        return currentUser().flatMap(u -> findApplication(applicationId)
                .map(a -> isClientOf(a.getProject(), u))).orElse(false);
    }

    /** ADMIN, the client who owns the project, or the freelancer who applied. */
    public boolean canDownloadCv(Long applicationId) {
        return currentUser().flatMap(u -> findApplication(applicationId).map(a ->
                u.getRole() == Role.ADMIN
                        || isFreelancerOf(a, u)
                        || isClientOf(a.getProject(), u))).orElse(false);
    }

    /** Approved projects are public to signed-in users; every other state is private to the people involved. */
    public boolean canViewProject(Long projectId) {
        return currentUser().flatMap(u -> findProject(projectId).map(p ->
                p.getProjectStatus() == ProjectStatus.APPROVED
                        || u.getRole() == Role.ADMIN
                        || isClientOf(p, u)
                        || (p.getFreelancer() != null && Objects.equals(p.getFreelancer().getId(), u.getId())))).orElse(false);
    }

    /** The project's client or its assigned freelancer. ADMIN is deliberately not a participant. */
    public boolean isChatParticipant(Long projectId) {
        return currentUser().flatMap(u -> findProject(projectId).map(p ->
                isClientOf(p, u)
                        || (p.getFreelancer() != null && Objects.equals(p.getFreelancer().getId(), u.getId()))))
                .orElse(false);
    }

    private static boolean isFreelancerOf(Application a, User u) {
        return a.getFreelancer() != null && Objects.equals(a.getFreelancer().getId(), u.getId());
    }

    private static boolean isClientOf(Project p, User u) {
        return p.getClient() != null && Objects.equals(p.getClient().getId(), u.getId());
    }

    private Optional<Project> findProject(Long id) {
        return fitsInt(id) ? projects.findById(id.intValue()) : Optional.empty();
    }

    private Optional<Application> findApplication(Long id) {
        return fitsInt(id) ? applications.findById(id.intValue()) : Optional.empty();
    }

    private static boolean fitsInt(Long id) {
        return id != null && id >= Integer.MIN_VALUE && id <= Integer.MAX_VALUE;
    }

    private Optional<User> currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            return Optional.empty();
        }
        if (auth.getPrincipal() instanceof User u) {
            return Optional.of(u);
        }
        return users.findByUsername(auth.getName());
    }
}
