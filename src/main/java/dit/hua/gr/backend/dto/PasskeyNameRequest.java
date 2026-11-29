package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record PasskeyNameRequest(@NotBlank @Size(max = 60) String name) {

    public PasskeyNameRequest {
        name = name == null ? null : name.strip();
    }
}
