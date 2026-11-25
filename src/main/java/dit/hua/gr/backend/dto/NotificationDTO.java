package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.NotificationType;

import java.util.Map;

public record NotificationDTO(
        Long id,
        NotificationType type,
        Map<String, String> params,
        String timestamp,
        boolean read) {
}
