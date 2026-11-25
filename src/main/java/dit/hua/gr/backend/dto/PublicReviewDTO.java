package dit.hua.gr.backend.dto;

import java.time.Instant;

/** A review as shown on a public profile: no project id or title and no author username. */
public record PublicReviewDTO(Integer id, String authorName, int rating, String comment, Instant createdAt) {
}
