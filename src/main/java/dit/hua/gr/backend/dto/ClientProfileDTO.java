package dit.hua.gr.backend.dto;

/** The signed-in client's own profile. {@code avatarUrl} is null when no photo was uploaded. */
public record ClientProfileDTO(String username, String email, String avatarUrl) {
}
