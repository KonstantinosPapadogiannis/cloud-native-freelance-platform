package dit.hua.gr.backend.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A list row has no messages or actions; the detail view carries both. */
public record AssistantConversationDTO(
        UUID id,
        String title,
        Instant updatedAt,
        @JsonInclude(JsonInclude.Include.NON_NULL) List<AssistantMessageDTO> messages,
        @JsonInclude(JsonInclude.Include.NON_NULL) List<AssistantActionDTO> actions) {
}
