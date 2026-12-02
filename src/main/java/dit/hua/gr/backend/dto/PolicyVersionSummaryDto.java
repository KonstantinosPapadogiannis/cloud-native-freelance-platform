package dit.hua.gr.backend.dto;

import java.time.LocalDate;

/** One entry of a policy's version history, without the text. Past versions are neither current nor upcoming. */
public record PolicyVersionSummaryDto(
        int version,
        LocalDate effectiveFrom,
        String legalReview,
        String changeSummary,
        boolean current,
        boolean upcoming) {}
