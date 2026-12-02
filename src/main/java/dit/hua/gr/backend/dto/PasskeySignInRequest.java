package dit.hua.gr.backend.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The ticket of a sign-in ceremony and the credential the browser answered it with. */
public record PasskeySignInRequest(
        @NotBlank @Size(max = 128) String ticket, @NotNull JsonNode credential) {}
