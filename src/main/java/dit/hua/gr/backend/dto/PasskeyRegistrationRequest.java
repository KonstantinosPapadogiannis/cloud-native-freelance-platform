package dit.hua.gr.backend.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** A finished registration ceremony and the name the user gave the passkey. */
public record PasskeyRegistrationRequest(
        @NotBlank @Size(max = 128) String ticket,
        @NotBlank @Size(max = 60) String name,
        @NotNull JsonNode credential) {

    public PasskeyRegistrationRequest {
        name = name == null ? null : name.strip();
    }
}
