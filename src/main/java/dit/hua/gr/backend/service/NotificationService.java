package dit.hua.gr.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.dto.NotificationDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Notification;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.NotificationRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.util.IsoTime;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);
    private static final TypeReference<Map<String, String>> PARAMS_TYPE = new TypeReference<>() {};

    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    public NotificationService(
            NotificationRepository notificationRepository, UserRepository userRepository, ObjectMapper objectMapper) {
        this.notificationRepository = notificationRepository;
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public Notification notify(User user, NotificationType type, Map<String, String> params) {
        Notification notification = new Notification();
        notification.setUser(user);
        notification.setType(type);
        notification.setParams(writeParams(params));
        notification.setTimestamp(LocalDateTime.now());
        notification.setRead(false);
        return notificationRepository.save(notification);
    }

    /** A project has at most one unread chat notification: a new message refreshes it instead of adding another. */
    @Transactional
    public void notifyNewMessage(User recipient, Integer projectId, Map<String, String> params) {
        List<Notification> unread = unreadMessageNotifications(recipient, projectId, params.get("freelancer"));
        if (unread.isEmpty()) {
            notify(recipient, NotificationType.NEW_MESSAGE, params);
            return;
        }
        Notification latest = unread.get(0);
        latest.setParams(writeParams(params));
        latest.setTimestamp(LocalDateTime.now());
    }

    /** Called when the user reads one conversation. */
    @Transactional
    public void markMessageNotificationsRead(User user, Integer projectId, String freelancer) {
        unreadMessageNotifications(user, projectId, freelancer).forEach(n -> n.setRead(true));
    }

    /** Notifications stored before conversations had a freelancer match every conversation of the project. */
    private List<Notification> unreadMessageNotifications(User user, Integer projectId, String freelancer) {
        return notificationRepository.findByUserAndTypeAndReadFalse(user, NotificationType.NEW_MESSAGE).stream()
                .filter(n -> {
                    Map<String, String> params = readParams(n.getParams());
                    String other = params.get("freelancer");
                    return String.valueOf(projectId).equals(params.get("projectId"))
                            && (freelancer == null || other == null || other.equals(freelancer));
                })
                .toList();
    }

    /** One notification per ADMIN user; does nothing when there is no admin. */
    @Transactional
    public void notifyAdmins(NotificationType type, Map<String, String> params) {
        List<User> admins = userRepository.findByRole(Role.ADMIN);
        if (admins.isEmpty()) {
            log.warn("No admin to notify about {}", type);
            return;
        }
        admins.forEach(admin -> notify(admin, type, params));
    }

    @Transactional(readOnly = true)
    public List<NotificationDTO> getUserNotifications(User user) {
        return notificationRepository.findByUserOrderByTimestampDesc(user).stream()
                .map(this::convertToDTO)
                .toList();
    }

    private NotificationDTO convertToDTO(Notification notification) {
        return new NotificationDTO(
                notification.getId(),
                notification.getType(),
                readParams(notification.getParams()),
                IsoTime.format(notification.getTimestamp()),
                notification.isRead());
    }

    @Transactional
    public void markAsRead(Long notificationId, User actor) {
        Notification notification = notificationRepository
                .findById(notificationId)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Notification " + notificationId + " not found"));
        if (!notification.getUser().getId().equals(actor.getId())) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    ErrorCode.FORBIDDEN,
                    "Notification " + notificationId + " belongs to another user");
        }
        notification.setRead(true);
        notificationRepository.save(notification);
    }

    @Transactional
    public void markAllAsRead(User user) {
        List<Notification> unreadNotifications = notificationRepository.findByUserAndReadFalse(user);
        unreadNotifications.forEach(notification -> notification.setRead(true));
        notificationRepository.saveAll(unreadNotifications);
    }

    @Transactional(readOnly = true)
    public long getUnreadCount(User user) {
        return notificationRepository.countByUserAndReadFalse(user);
    }

    private String writeParams(Map<String, String> params) {
        try {
            return objectMapper.writeValueAsString(params == null ? Map.of() : params);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot serialize notification params", e);
        }
    }

    private Map<String, String> readParams(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            return objectMapper.readValue(json, PARAMS_TYPE);
        } catch (JsonProcessingException e) {
            log.warn("Unreadable notification params, treating as empty");
            return Map.of();
        }
    }
}
