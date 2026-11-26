package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.NotBlank;

public record AssistantNewConversationRequest(
        @NotBlank String title) {
}
