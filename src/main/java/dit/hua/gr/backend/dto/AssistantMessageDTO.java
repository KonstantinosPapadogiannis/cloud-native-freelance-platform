package dit.hua.gr.backend.dto;

import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.model.AssistantMessageKind;
import java.time.Instant;
import java.util.UUID;

public record AssistantMessageDTO(
        int seq,
        AssistantMessageKind kind,
        String content,
        JsonNode tools,
        UUID actionId,
        Instant createdAt) {
}
