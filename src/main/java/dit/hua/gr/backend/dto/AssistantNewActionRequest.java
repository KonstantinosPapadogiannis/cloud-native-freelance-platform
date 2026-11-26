package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record AssistantNewActionRequest(
        @NotNull UUID conversationId,
        Integer messageSeq,
        @NotBlank @Size(max = 80) String tool,
        @NotBlank @Size(max = 160) String title,
        @NotNull Map<String, Object> params,
        @NotNull List<Map<String, Object>> display,
        @Size(max = 120) String toolUseId) {
}
