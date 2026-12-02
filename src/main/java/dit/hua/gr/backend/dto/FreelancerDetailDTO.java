package dit.hua.gr.backend.dto;

import java.util.List;

public record FreelancerDetailDTO(
        String username,
        String displayName,
        String title,
        String city,
        Double hourlyRate,
        String avatarUrl,
        String bio,
        List<String> skills,
        List<String> categories,
        Double averageRating,
        long reviewCount,
        List<PortfolioItemDTO> portfolio,
        List<PublicReviewDTO> reviews) {}
