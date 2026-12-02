package dit.hua.gr.backend.dto;

import java.time.Instant;
import java.time.LocalDate;

/** An approved project as shown to anonymous visitors. It never names the client. */
public record PublicProjectDTO(
        Integer id,
        String title,
        String description,
        Double budget,
        LocalDate deadline,
        Instant createdAt,
        String imageUrl) {}
