package dit.hua.gr.backend.dto;

import java.time.Instant;

/** A written review with both people, for the landing page carousel. No project id, title or author username. */
public record FeaturedReviewDTO(Integer id, int rating, String comment, Instant createdAt,
                                String authorName, String authorAvatarUrl,
                                String freelancerUsername, String freelancerName, String freelancerTitle,
                                String freelancerAvatarUrl) {
}
