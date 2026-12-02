package dit.hua.gr.backend.dto;

import java.time.LocalDate;

/** A policy in the list. {@code currentVersion} is null while only an upcoming version exists. */
public record PolicySummaryDto(
        String slug,
        String title,
        Integer currentVersion,
        Integer upcomingVersion,
        LocalDate upcomingFrom,
        String legalReview) {}
