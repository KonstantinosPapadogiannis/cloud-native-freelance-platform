package dit.hua.gr.backend.dto;

/** {@code averageRating} is null when there are no reviews, so the UI can hide the figure. */
public record PublicStatsDTO(long freelancers, long completedProjects, long reviews, Double averageRating) {
}
