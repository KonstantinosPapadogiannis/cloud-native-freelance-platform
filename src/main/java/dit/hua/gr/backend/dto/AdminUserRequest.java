package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.Role;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Admin create/update payload. The password is optional on update. */
public record AdminUserRequest(
        @NotBlank String username,
        @NotBlank @Email String email,
        @Size(min = 8) String password,
        @NotNull Role role) {
}
