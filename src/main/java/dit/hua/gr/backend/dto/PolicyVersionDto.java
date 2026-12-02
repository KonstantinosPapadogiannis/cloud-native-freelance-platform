package dit.hua.gr.backend.dto;

import java.time.LocalDate;

/** The full text of one policy version. */
public record PolicyVersionDto(
        String slug,
        String title,
        int version,
        LocalDate effectiveFrom,
        String legalReview,
        String changeSummary,
        String body,
        boolean upcoming) {}
