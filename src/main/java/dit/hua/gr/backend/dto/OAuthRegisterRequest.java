package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.Role;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** The sign-up form after a provider. The email counts only when the provider did not vouch for one. */
public record OAuthRegisterRequest(
        @NotBlank @Size(min = 3, max = 50) @Pattern(regexp = Usernames.PATTERN, message = Usernames.MESSAGE)
        String username,

        @NotNull Role role,
        @Email @Size(max = 254) String email) {}
