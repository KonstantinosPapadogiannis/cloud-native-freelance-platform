package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.Size;

/** A blank name goes back to showing the username. */
public record ClientProfileRequest(@Size(max = 80) String displayName) {
}
