package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.AssistantMessageKind;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record AssistantNewMessageRequest(
        @NotNull AssistantMessageKind kind,
        @NotNull String content,
        List<Map<String, Object>> tools,
        UUID actionId) {
}
