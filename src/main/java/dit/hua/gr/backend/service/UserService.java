package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.AdminUserRequest;
import dit.hua.gr.backend.dto.UserDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.NotificationRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.InvalidDataAccessApiUsageException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserService {

    private final UserRepository userRepository;
    private final EmailService emailService;
    private final PasswordEncoder passwordEncoder;
    private final ProjectRepository projectRepository;
    private final NotificationService notificationService;
    private final NotificationRepository notificationRepository;
    private final DisplayNames names;

    @Autowired
    public UserService(
            UserRepository userRepository,
            EmailService emailService,
            PasswordEncoder passwordEncoder,
            ProjectRepository projectRepository,
            NotificationService notificationService,
            NotificationRepository notificationRepository,
            DisplayNames names) {
        this.userRepository = userRepository;
        this.emailService = emailService;
        this.passwordEncoder = passwordEncoder;
        this.projectRepository = projectRepository;
        this.notificationService = notificationService;
        this.notificationRepository = notificationRepository;
        this.names = names;
    }

    /** Admin-created account: the password is always stored as a bcrypt hash. */
    public User createUser(AdminUserRequest request) {
        if (request.password() == null || request.password().isBlank()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorCode.VALIDATION_FAILED,
                    "A password of at least 8 characters is required");
        }
        assertUnique(request, null);
        User user = new User();
        user.setUsername(request.username().trim());
        user.setEmail(request.email().trim());
        user.setPassword(passwordEncoder.encode(request.password()));
        user.setRole(request.role());
        return AccountConflicts.saveOrConflict(userRepository, user);
    }

    private void assertUnique(AdminUserRequest request, User self) {
        String username = request.username().trim();
        // An unchanged username is not checked again, so that names that clashed before the check stay editable.
        boolean usernameUnchanged = self != null && self.getUsername().equals(username);
        if (!usernameUnchanged) {
            if (self == null ? names.takenByAnyone(username) : names.takenByOther(self.getId(), username)) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.USERNAME_TAKEN, "Username is already taken");
            }
            DisplayNames.requireOneAlphabetPerWord(username);
        }
        boolean emailUnchanged =
                self != null && self.getEmail().equalsIgnoreCase(request.email().trim());
        if (!emailUnchanged
                && userRepository.existsByEmailIgnoreCase(request.email().trim())) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.EMAIL_TAKEN, "Email is already registered");
        }
    }

    public User findOrThrow(Integer id) {
        return userRepository
                .findById(id)
                .orElseThrow(
                        () -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "User " + id + " not found"));
    }

    public User findByUsernameOrThrow(String username) {
        return userRepository
                .findByUsername(username)
                .orElseThrow(() ->
                        new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "User " + username + " not found"));
    }

    public User updateUser(Integer id, AdminUserRequest request, String actorUsername) {
        User user = findOrThrow(id);
        if (user.getUsername().equals(actorUsername) && request.role() != user.getRole()) {
            throw selfLockout();
        }
        assertUnique(request, user);
        if (!user.getEmail().equalsIgnoreCase(request.email().trim())) {
            // Nobody has vouched for the new address.
            user.setEmailVerified(false);
        }
        boolean newPassword = request.password() != null && !request.password().isBlank();
        boolean credentialsChanged = newPassword
                || !user.getUsername().equals(request.username().trim())
                || user.getRole() != request.role();
        user.setUsername(request.username().trim());
        user.setEmail(request.email().trim());
        user.setRole(request.role());
        if (newPassword) {
            user.setPassword(passwordEncoder.encode(request.password()));
        }
        if (credentialsChanged) {
            // Tokens carry the old version, so every open session ends, as after a password reset.
            user.setTokenVersion(user.getTokenVersion() + 1);
        }
        return AccountConflicts.saveOrConflict(userRepository, user);
    }

    @Transactional
    public User setVerified(String username, boolean verified, String reason, String actorUsername) {
        User user = findByUsernameOrThrow(username);
        // An unapproved account is refused on every request, so revoking your own approval locks you out.
        if (!verified && user.getUsername().equals(actorUsername)) {
            throw selfLockout();
        }
        boolean revoked = user.isVerified() && !verified;
        user.setVerified(verified);
        user.setVerificationReason(reason.trim());
        User saved = userRepository.save(user);
        notificationService.notify(
                saved,
                verified ? NotificationType.ACCOUNT_APPROVED : NotificationType.ACCOUNT_REVOKED,
                Map.of("reason", saved.getVerificationReason()));
        if (verified) {
            emailService.sendVerificationEmail(saved.getEmail(), saved.publicName());
        } else if (revoked) {
            emailService.sendRevocationEmail(saved.getEmail(), saved.publicName(), saved.getVerificationReason());
        }
        return saved;
    }

    // An admin who demotes, unapproves or deletes themselves could leave the platform with no admin at all.
    private static ApiException selfLockout() {
        return new ApiException(
                HttpStatus.CONFLICT,
                ErrorCode.SELF_LOCKOUT,
                "Admins cannot change their own role, revoke their own approval or delete themselves");
    }

    @Transactional
    public void deleteUserChecked(Integer id, String actorUsername) {
        User user = findOrThrow(id);
        if (user.getUsername().equals(actorUsername)) {
            throw selfLockout();
        }
        // Work in progress and finished work are history: deleting a client would cascade to their projects.
        boolean hasWork = Stream.of(ProjectStatus.IN_PROGRESS, ProjectStatus.COMPLETED)
                .flatMap(status -> projectRepository.findByProjectStatus(status).stream())
                .anyMatch(p -> p.getClient().getId().equals(id)
                        || (p.getFreelancer() != null
                                && p.getFreelancer().getId().equals(id)));
        if (hasWork) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorCode.USER_IN_USE,
                    "The user has projects in progress or completed and cannot be deleted");
        }
        try {
            // The user's own inbox goes with the account; history shared with others still blocks the delete.
            notificationRepository.deleteByUser(user);
            userRepository.delete(user);
            userRepository.flush();
        } catch (DataIntegrityViolationException | InvalidDataAccessApiUsageException e) {
            // Hibernate reports the second one when a loaded project still points at the user being removed.
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorCode.USER_IN_USE,
                    "The user is referenced by other records and cannot be deleted");
        }
    }

    public Optional<User> findUserByUsername(String username) {
        return userRepository.findByUsername(username);
    }

    public List<UserDTO> findAllUsers() {
        List<User> users = userRepository.findAll();
        return users.stream()
                .map(user -> new UserDTO(
                        user.getId(),
                        user.getUsername(),
                        user.getEmail(),
                        user.getRole(),
                        user.isVerified(),
                        user.publicName(),
                        ProfileMapper.avatarUrl(user.publicAvatarKey())))
                .collect(Collectors.toList());
    }
}
