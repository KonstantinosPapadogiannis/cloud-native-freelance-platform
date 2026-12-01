package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.ProjectStatus;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;

public record ProjectDetailDTO(
        Integer id,
        String title,
        String description,
        Double budget,
        LocalDate deadline,
        String clientUsername,
        String freelancerUsername,
        ProjectStatus projectStatus,
        String statusReason,
        Instant statusChangedAt,
        LocalDateTime createdAt,
        String imageUrl,
        String clientName,
        String freelancerName) {
}
