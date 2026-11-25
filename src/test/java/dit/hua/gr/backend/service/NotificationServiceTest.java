package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.NotificationDTO;
import dit.hua.gr.backend.model.Notification;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.repository.NotificationRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.util.Map;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import org.mockito.Spy;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class NotificationServiceTest {

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private UserRepository userRepository;

    @Spy
    private ObjectMapper objectMapper = new ObjectMapper();

    @InjectMocks
    private NotificationService notificationService;

    private User testUser;
    private Notification testNotification;

    @BeforeEach
    void setUp() {
        // Δημιουργία test user
        testUser = new User();
        testUser.setId(1);
        testUser.setUsername("testuser");
        testUser.setEmail("test@example.com");
        testUser.setPassword("password");
        testUser.setRole(Role.FREELANCER);
        testUser.setVerified(true);

        // Δημιουργία test notification
        testNotification = new Notification();
        testNotification.setId(1L);
        testNotification.setUser(testUser);
        testNotification.setParams("{\"projectTitle\":\"Site\"}");
        testNotification.setTimestamp(LocalDateTime.now());
        testNotification.setRead(false);
        testNotification.setType(NotificationType.APPLICATION_RECEIVED);
    }

    @Test
    void notifyStoresTypeAndParamsAsJson() throws Exception {
        when(notificationRepository.save(any(Notification.class))).thenAnswer(i -> i.getArgument(0));

        Notification saved = notificationService.notify(
                testUser, NotificationType.PROJECT_APPROVED, Map.of("projectTitle", "Site", "projectId", "7"));

        assertEquals(NotificationType.PROJECT_APPROVED, saved.getType());
        assertEquals(testUser, saved.getUser());
        assertFalse(saved.isRead());
        assertNull(saved.getMessage());
        Map<?, ?> stored = objectMapper.readValue(saved.getParams(), Map.class);
        assertEquals("Site", stored.get("projectTitle"));
        assertEquals("7", stored.get("projectId"));
    }

    @Test
    void notifyAdminsCreatesOneRowPerAdmin() {
        User admin1 = new User();
        admin1.setId(10);
        admin1.setRole(Role.ADMIN);
        User admin2 = new User();
        admin2.setId(11);
        admin2.setRole(Role.ADMIN);
        when(userRepository.findByRole(Role.ADMIN)).thenReturn(List.of(admin1, admin2));
        when(notificationRepository.save(any(Notification.class))).thenAnswer(i -> i.getArgument(0));

        notificationService.notifyAdmins(NotificationType.USER_REGISTERED, Map.of("username", "bob"));

        verify(notificationRepository, times(2)).save(any(Notification.class));
    }

    @Test
    void notifyAdminsWithoutAdminsIsNoop() {
        when(userRepository.findByRole(Role.ADMIN)).thenReturn(List.of());

        notificationService.notifyAdmins(NotificationType.USER_REGISTERED, Map.of("username", "bob"));

        verify(notificationRepository, never()).save(any(Notification.class));
    }

    @Test
    void getUserNotifications_ShouldReturnUserNotificationsAsDTO() {
        // Arrange
        Notification notification2 = new Notification();
        notification2.setId(2L);
        notification2.setUser(testUser);
        notification2.setParams(null);
        notification2.setTimestamp(LocalDateTime.now().minusHours(1));
        notification2.setRead(true);
        notification2.setType(NotificationType.APPLICATION_ACCEPTED);

        List<Notification> notifications = Arrays.asList(testNotification, notification2);
        when(notificationRepository.findByUserOrderByTimestampDesc(testUser)).thenReturn(notifications);

        // Act
        List<NotificationDTO> notificationDTOs = notificationService.getUserNotifications(testUser);

        // Assert
        assertEquals(2, notificationDTOs.size());
        assertEquals(testNotification.getId(), notificationDTOs.get(0).id());
        assertEquals("Site", notificationDTOs.get(0).params().get("projectTitle"));
        assertEquals(testNotification.getType(), notificationDTOs.get(0).type());
        assertFalse(notificationDTOs.get(0).read());
        
        assertEquals(notification2.getId(), notificationDTOs.get(1).id());
        assertTrue(notificationDTOs.get(1).params().isEmpty());
        assertEquals(notification2.getType(), notificationDTOs.get(1).type());
        assertTrue(notificationDTOs.get(1).read());
        
        verify(notificationRepository, times(1)).findByUserOrderByTimestampDesc(testUser);
    }

    @Test
    void markAsRead_ShouldMarkNotificationAsRead() {
        // Arrange
        when(notificationRepository.findById(1L)).thenReturn(Optional.of(testNotification));
        when(notificationRepository.save(any(Notification.class))).thenReturn(testNotification);

        // Act
        notificationService.markAsRead(1L, testUser);

        // Assert
        assertTrue(testNotification.isRead());
        verify(notificationRepository).findById(1L);
        verify(notificationRepository).save(testNotification);
    }

    @Test
    void markAsRead_WhenNotificationDoesNotExist_ShouldThrowNotFound() {
        when(notificationRepository.findById(999L)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> notificationService.markAsRead(999L, testUser));

        assertEquals(ErrorCode.NOT_FOUND, ex.getCode());
        verify(notificationRepository, never()).save(any(Notification.class));
    }

    @Test
    void markAllAsRead_ShouldMarkAllUserNotificationsAsRead() {
        // Arrange
        Notification notification1 = new Notification();
        notification1.setId(1L);
        notification1.setUser(testUser);
        notification1.setRead(false);

        Notification notification2 = new Notification();
        notification2.setId(2L);
        notification2.setUser(testUser);
        notification2.setRead(false);

        List<Notification> unreadNotifications = Arrays.asList(notification1, notification2);
        when(notificationRepository.findByUserAndReadFalse(testUser)).thenReturn(unreadNotifications);
        when(notificationRepository.saveAll(anyList())).thenReturn(unreadNotifications);

        // Act
        notificationService.markAllAsRead(testUser);

        // Assert
        assertTrue(notification1.isRead());
        assertTrue(notification2.isRead());
        verify(notificationRepository).findByUserAndReadFalse(testUser);
        verify(notificationRepository).saveAll(unreadNotifications);
    }

    @Test
    void getUnreadCount_ShouldReturnNumberOfUnreadNotifications() {
        // Arrange
        when(notificationRepository.countByUserAndReadFalse(testUser)).thenReturn(5L);

        // Act
        long unreadCount = notificationService.getUnreadCount(testUser);

        // Assert
        assertEquals(5L, unreadCount);
        verify(notificationRepository).countByUserAndReadFalse(testUser);
    }

    @Test
    void convertToDTO_ShouldConvertNotificationToDTO() {
        // Arrange - Χρησιμοποιούμε private μέθοδο μέσω reflection
        java.lang.reflect.Method method;
        try {
            method = NotificationService.class.getDeclaredMethod("convertToDTO", Notification.class);
            method.setAccessible(true);

            // Act
            NotificationDTO dto = (NotificationDTO) method.invoke(notificationService, testNotification);

            // Assert
            assertEquals(testNotification.getId(), dto.id());
            assertEquals("Site", dto.params().get("projectTitle"));
            assertEquals(testNotification.isRead(), dto.read());
            assertEquals(testNotification.getType(), dto.type());
            // Flexible timestamp comparison - check if timestamp has correct format and current date
            assertNotNull(dto.timestamp());
            String expectedDatePattern = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd"));
            assertTrue(dto.timestamp().contains(expectedDatePattern), 
                "Expected timestamp to contain current date " + expectedDatePattern + " but was: " + dto.timestamp());
            assertTrue(dto.timestamp().matches(".*(Z|[+-]\\d\\d:\\d\\d)$"),
                "Timestamp should be ISO-8601 with offset but was: " + dto.timestamp());
        } catch (Exception e) {
            fail("Exception thrown while testing convertToDTO: " + e.getMessage());
        }
    }
} 