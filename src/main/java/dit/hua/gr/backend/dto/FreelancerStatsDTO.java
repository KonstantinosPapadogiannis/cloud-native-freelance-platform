package dit.hua.gr.backend.dto;

/** {@code successRate} (0..1) and {@code averageRating} are null until there is something to measure. */
public record FreelancerStatsDTO(
        long activeProjects,
        long completedProjects,
        long pendingApplications,
        long acceptedApplications,
        long rejectedApplications,
        Double successRate,
        double totalEarnings,
        Double averageRating,
        long reviewCount) {}
