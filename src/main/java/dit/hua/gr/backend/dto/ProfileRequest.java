package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Set;

/** The editable fields of a freelancer profile. {@code categories} holds category slugs. */
public record ProfileRequest(
        @NotBlank @Size(max = 80) String displayName,
        @Size(max = 120) String title,
        @Size(max = 80) String city,
        @DecimalMin("0") @DecimalMax("10000") Double hourlyRate,
        @Size(max = 4000) String bio,
        @Size(max = 20) Set<@NotBlank @Size(max = 60) String> skills,
        @Size(max = 10) Set<@NotBlank @Size(max = 60) String> categories) {
}
