package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Set;

public record PortfolioRequest(
        @NotBlank @Size(max = 120) String title,
        @Size(max = 4000) String description,
        @Size(max = 10) Set<@NotBlank @Size(max = 40) String> tags) {
}
