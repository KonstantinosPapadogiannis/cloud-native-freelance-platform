package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;

public record AssistantUpdateMessageRequest(
        @NotNull String content,
        List<Map<String, Object>> tools) {
}
