package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.NotNull;
import java.util.List;

public record AssistantResultRequest(
        @NotNull Boolean ok,
        @NotNull String summary,
        List<Object> entities) {
}
