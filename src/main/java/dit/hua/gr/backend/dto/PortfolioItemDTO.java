package dit.hua.gr.backend.dto;

import java.time.Instant;
import java.util.List;

public record PortfolioItemDTO(
        Integer id,
        String title,
        String description,
        String imageUrl,
        List<String> tags,
        Instant createdAt,
        String freelancerUsername,
        String freelancerName,
        String freelancerTitle,
        String freelancerAvatarUrl) {}
