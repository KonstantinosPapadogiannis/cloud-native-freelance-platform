package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.LoginRequest;
import dit.hua.gr.backend.dto.RegisterRequest;
import dit.hua.gr.backend.dto.RegisterResponse;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.AuthenticationResponse;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthenticationService {

    private final UserRepository repository;
    private final PasswordEncoder passwordEncoder;
    private final AuthSessionService sessions;
    private final NotificationService notificationService;
    private final DisplayNames names;
    /** Compared when there is no stored hash, so that such an attempt takes as long as a wrong password. */
    private final String absentPasswordHash;

    public AuthenticationService(
            UserRepository repository,
            PasswordEncoder passwordEncoder,
            AuthSessionService sessions,
            NotificationService notificationService,
            DisplayNames names) {
        this.repository = repository;
        this.passwordEncoder = passwordEncoder;
        this.sessions = sessions;
        this.notificationService = notificationService;
        this.names = names;
        this.absentPasswordHash = passwordEncoder.encode(UUID.randomUUID().toString());
    }

    @Transactional
    public RegisterResponse register(RegisterRequest request) {
        if (request.role() != Role.CLIENT && request.role() != Role.FREELANCER) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "role: must be CLIENT or FREELANCER");
        }
        // Not only the same username: no name another account goes by, as a reader would see it.
        if (names.takenByAnyone(request.username()) || names.reservedForSignUp(request.username())) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.USERNAME_TAKEN, "Username is already taken");
        }
        DisplayNames.requireOneAlphabetPerWord(request.username());
        if (repository.existsByEmailIgnoreCase(request.email())) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.EMAIL_TAKEN, "Email is already registered");
        }

        User user = new User();
        user.setUsername(request.username());
        user.setEmail(request.email());
        user.setPassword(passwordEncoder.encode(request.password()));
        user.setRole(request.role());
        user.setVerified(false);
        User saved = AccountConflicts.saveOrConflict(repository, user);
        notificationService.notifyAdmins(
                NotificationType.USER_REGISTERED,
                Map.of("username", saved.getUsername(), "role", saved.getRole().name()));
        return RegisterResponse.from(saved);
    }

    public AuthenticationResponse authenticate(LoginRequest request) {
        // The password is checked before the approval state, so a pending answer never confirms an unknown guess.
        User user = repository.findByUsername(request.username()).orElse(null);
        String storedHash = user == null ? null : user.getPassword();
        boolean matches =
                passwordEncoder.matches(request.password(), storedHash == null ? absentPasswordHash : storedHash);
        if (storedHash == null || !matches) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Invalid username or password");
        }
        if (!user.isVerified()) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.ACCOUNT_PENDING, "Account is awaiting approval");
        }
        return new AuthenticationResponse(
                sessions.start(user, SessionMethod.PASSWORD), user.getRole(), user.isVerified());
    }
}
