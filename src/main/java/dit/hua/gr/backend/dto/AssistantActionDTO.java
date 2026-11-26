package dit.hua.gr.backend.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.model.AssistantActionStatus;
import java.time.Instant;
import java.util.UUID;

/** {@code owner} is set only in the admin's all-users action log. */
public record AssistantActionDTO(
        UUID id,
        UUID conversationId,
        Integer messageSeq,
        String tool,
        String title,
        JsonNode params,
        JsonNode display,
        AssistantActionStatus status,
        Instant createdAt,
        Instant expiresAt,
        Instant decidedAt,
        String resultSummary,
        JsonNode resultEntities,
        @JsonInclude(JsonInclude.Include.NON_NULL) String owner) {
}
