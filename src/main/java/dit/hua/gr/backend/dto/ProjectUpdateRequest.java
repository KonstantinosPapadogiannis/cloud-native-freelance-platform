package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/**
 * Editable fields only: no client, freelancer or status. Unknown JSON properties are ignored. The deadline is
 * checked against today in the service, because an admin may save a project with the deadline it already has.
 */
public record ProjectUpdateRequest(
        @NotBlank @Size(max = 150) String title,
        @NotBlank @Size(max = 5000) String description,
        @NotNull @Positive Double budget,
        @NotNull LocalDate deadline) {}
