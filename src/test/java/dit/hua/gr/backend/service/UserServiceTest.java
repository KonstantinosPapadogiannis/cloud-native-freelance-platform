package dit.hua.gr.backend.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

import dit.hua.gr.backend.dto.UserDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

@ExtendWith(MockitoExtension.class)
public class UserServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private EmailService emailService;

    @Mock
    private NotificationService notificationService;

    @InjectMocks
    private UserService userService;

    private User testUser;

    @BeforeEach
    void setUp() {
        // Create a test user
        testUser = new User();
        testUser.setId(1);
        testUser.setUsername("testuser");
        testUser.setEmail("test@example.com");
        testUser.setPassword("password");
        testUser.setRole(Role.FREELANCER);
        testUser.setVerified(false);
    }

    @Test
    void setVerified_approval_notifiesAndSendsTheVerificationEmail() {
        when(userRepository.findByUsername("testuser")).thenReturn(Optional.of(testUser));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        User saved = userService.setVerified("testuser", true, "  Documents checked  ");

        assertTrue(saved.isVerified());
        assertEquals("Documents checked", saved.getVerificationReason());
        verify(notificationService)
                .notify(testUser, NotificationType.ACCOUNT_APPROVED, Map.of("reason", "Documents checked"));
        verify(emailService).sendVerificationEmail(testUser.getEmail(), testUser.publicName());
        verify(emailService, never()).sendRevocationEmail(anyString(), anyString(), anyString());
    }

    @Test
    void setVerified_revokingAVerifiedUser_sendsTheRevocationEmail() {
        testUser.setVerified(true);
        when(userRepository.findByUsername("testuser")).thenReturn(Optional.of(testUser));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        User saved = userService.setVerified("testuser", false, "Fake profile");

        assertFalse(saved.isVerified());
        verify(notificationService)
                .notify(testUser, NotificationType.ACCOUNT_REVOKED, Map.of("reason", "Fake profile"));
        verify(emailService).sendRevocationEmail(testUser.getEmail(), testUser.publicName(), "Fake profile");
        verify(emailService, never()).sendVerificationEmail(anyString(), anyString());
    }

    @Test
    void setVerified_rejectingAnUnverifiedUser_sendsNoEmail() {
        when(userRepository.findByUsername("testuser")).thenReturn(Optional.of(testUser));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        userService.setVerified("testuser", false, "Missing documents");

        verify(notificationService)
                .notify(testUser, NotificationType.ACCOUNT_REVOKED, Map.of("reason", "Missing documents"));
        verifyNoInteractions(emailService);
    }

    @Test
    void setVerified_unknownUser_throwsNotFoundAndChangesNothing() {
        when(userRepository.findByUsername("nonexistent")).thenReturn(Optional.empty());

        ApiException exception =
                assertThrows(ApiException.class, () -> userService.setVerified("nonexistent", true, "ok"));

        assertEquals(HttpStatus.NOT_FOUND, exception.getStatus());
        verify(userRepository, never()).save(any(User.class));
        verifyNoInteractions(notificationService, emailService);
    }

    @Test
    void findUserByUsername_WhenUserExists_ShouldReturnUser() {
        // Arrange
        when(userRepository.findByUsername("testuser")).thenReturn(Optional.of(testUser));

        // Act
        Optional<User> foundUser = userService.findUserByUsername("testuser");

        // Assert
        assertTrue(foundUser.isPresent());
        assertEquals(testUser.getUsername(), foundUser.get().getUsername());
        verify(userRepository).findByUsername("testuser");
    }

    @Test
    void findUserByUsername_WhenUserDoesNotExist_ShouldReturnEmpty() {
        // Arrange
        when(userRepository.findByUsername("nonexistent")).thenReturn(Optional.empty());

        // Act
        Optional<User> foundUser = userService.findUserByUsername("nonexistent");

        // Assert
        assertFalse(foundUser.isPresent());
        verify(userRepository).findByUsername("nonexistent");
    }

    @Test
    void findAllUsers_ShouldReturnListOfUserDTOs() {
        // Arrange
        User user1 = new User();
        user1.setId(1);
        user1.setUsername("user1");
        user1.setEmail("user1@example.com");
        user1.setRole(Role.CLIENT);
        user1.setVerified(true);

        User user2 = new User();
        user2.setId(2);
        user2.setUsername("user2");
        user2.setEmail("user2@example.com");
        user2.setRole(Role.FREELANCER);
        user2.setVerified(false);

        when(userRepository.findAll()).thenReturn(Arrays.asList(user1, user2));

        // Act
        List<UserDTO> userDTOs = userService.findAllUsers();

        // Assert
        assertEquals(2, userDTOs.size());
        assertEquals("user1", userDTOs.get(0).getUsername());
        assertEquals("user2", userDTOs.get(1).getUsername());
        assertEquals(Role.CLIENT, userDTOs.get(0).getRole());
        assertEquals(Role.FREELANCER, userDTOs.get(1).getRole());
        assertTrue(userDTOs.get(0).getVerified());
        assertFalse(userDTOs.get(1).getVerified());
        verify(userRepository).findAll();
    }
}
