package dit.hua.gr.backend.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

import dit.hua.gr.backend.dto.LoginRequest;
import dit.hua.gr.backend.dto.RegisterRequest;
import dit.hua.gr.backend.dto.RegisterResponse;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.AuthenticationResponse;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

@ExtendWith(MockitoExtension.class)
class AuthenticationServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private AuthSessionService sessions;

    @Mock
    private NotificationService notificationService;

    @Mock
    private DisplayNames names;

    @InjectMocks
    private AuthenticationService authenticationService;

    private User testUser;

    @BeforeEach
    void setUp() {
        testUser = new User();
        testUser.setUsername("testuser");
        testUser.setEmail("test@example.com");
        testUser.setPassword("encodedPassword");
        testUser.setRole(Role.CLIENT);
        testUser.setVerified(true);
    }

    @Test
    void register_ShouldSaveEncodedUnverifiedUserAndReturnNoToken() {
        when(passwordEncoder.encode("password1")).thenReturn("encodedPassword");
        when(userRepository.saveAndFlush(any(User.class))).thenAnswer(i -> i.getArgument(0));

        RegisterResponse response = authenticationService.register(
                new RegisterRequest("testuser", "test@example.com", "password1", Role.CLIENT));

        assertEquals("testuser", response.username());
        assertEquals(Role.CLIENT, response.role());
        assertFalse(response.isVerified());

        ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
        verify(userRepository).saveAndFlush(userCaptor.capture());
        User savedUser = userCaptor.getValue();
        assertEquals("test@example.com", savedUser.getEmail());
        assertEquals("encodedPassword", savedUser.getPassword());
        assertFalse(savedUser.isVerified());
        verifyNoInteractions(sessions);
    }

    @Test
    void register_AsAdmin_ShouldBeRejected() {
        ApiException ex = assertThrows(
                ApiException.class,
                () -> authenticationService.register(
                        new RegisterRequest("testuser", "test@example.com", "password1", Role.ADMIN)));
        assertEquals(ErrorCode.VALIDATION_FAILED, ex.getCode());
        verify(userRepository, never()).saveAndFlush(any());
    }

    @Test
    void authenticate_ShouldReturnTokenRoleAndVerified() {
        when(userRepository.findByUsername("testuser")).thenReturn(Optional.of(testUser));
        when(passwordEncoder.matches("password1", "encodedPassword")).thenReturn(true);
        when(sessions.start(testUser, SessionMethod.PASSWORD)).thenReturn("jwt-token");

        AuthenticationResponse response = authenticationService.authenticate(new LoginRequest("testuser", "password1"));

        assertEquals("jwt-token", response.getToken());
        assertEquals(Role.CLIENT, response.getRole());
        assertTrue(response.isVerified());
    }

    @Test
    void authenticate_WhenUserNotFound_ShouldThrowUnauthenticated() {
        when(userRepository.findByUsername("testuser")).thenReturn(Optional.empty());

        ApiException ex = assertThrows(
                ApiException.class,
                () -> authenticationService.authenticate(new LoginRequest("testuser", "password1")));
        assertEquals(ErrorCode.UNAUTHENTICATED, ex.getCode());
    }

    /** An unknown username must cost one hash comparison too, or the response time reveals which accounts exist. */
    @Test
    void authenticate_WhenUserNotFound_ShouldStillCompareAgainstADummyHash() {
        when(passwordEncoder.encode(anyString())).thenReturn("dummyHash");
        AuthenticationService service =
                new AuthenticationService(userRepository, passwordEncoder, sessions, notificationService, names);
        when(userRepository.findByUsername("ghost")).thenReturn(Optional.empty());

        assertThrows(ApiException.class, () -> service.authenticate(new LoginRequest("ghost", "password1")));

        verify(passwordEncoder).matches("password1", "dummyHash");
    }

    @Test
    void authenticate_WhenAccountHasNoPassword_ShouldCompareAgainstADummyHashAndRefuse() {
        when(passwordEncoder.encode(anyString())).thenReturn("dummyHash");
        AuthenticationService service =
                new AuthenticationService(userRepository, passwordEncoder, sessions, notificationService, names);
        testUser.setPassword(null);
        when(userRepository.findByUsername("testuser")).thenReturn(Optional.of(testUser));
        // Even a match against the dummy hash must not sign anyone in.
        when(passwordEncoder.matches("password1", "dummyHash")).thenReturn(true);

        ApiException ex =
                assertThrows(ApiException.class, () -> service.authenticate(new LoginRequest("testuser", "password1")));

        assertEquals(ErrorCode.UNAUTHENTICATED, ex.getCode());
        verifyNoInteractions(sessions);
    }
}
