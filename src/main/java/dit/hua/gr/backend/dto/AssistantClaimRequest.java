package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.NotNull;

public record AssistantClaimRequest(
        @NotNull Boolean approve) {
}
