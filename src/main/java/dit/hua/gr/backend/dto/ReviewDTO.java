package dit.hua.gr.backend.dto;

import java.time.Instant;

public record ReviewDTO(
        Integer id,
        Integer projectId,
        String projectTitle,
        String authorUsername,
        String authorName,
        String targetUsername,
        int rating,
        String comment,
        Instant createdAt,
        String targetName) {}
