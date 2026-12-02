package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.NotNull;
import java.util.List;

/** How an approved action ended, as the assistant saw it. */
public record AssistantResultRequest(
        @NotNull Outcome status, @NotNull String summary, List<Object> entities) {

    /** UNKNOWN: the call to the tool was cut off, so the change may have happened. */
    public enum Outcome {
        CONFIRMED,
        FAILED,
        UNKNOWN
    }
}
