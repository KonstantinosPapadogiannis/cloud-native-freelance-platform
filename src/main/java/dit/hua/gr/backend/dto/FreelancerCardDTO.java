package dit.hua.gr.backend.dto;

import java.util.List;

/** What the public list shows. No email, no password, no internal ids. */
public record FreelancerCardDTO(
        String username,
        String displayName,
        String title,
        String city,
        Double hourlyRate,
        String avatarUrl,
        List<String> skills,
        List<String> categories,
        Double averageRating,
        long reviewCount,
        String coverImageUrl) {}
