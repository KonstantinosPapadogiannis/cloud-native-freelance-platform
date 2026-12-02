package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import java.time.Instant;

public record UserDetailDTO(
        Integer id, String username, String email, Role role, boolean isVerified, Instant createdAt) {

    public static UserDetailDTO from(User u) {
        return new UserDetailDTO(
                u.getId(), u.getUsername(), u.getEmail(), u.getRole(), u.isVerified(), u.getCreatedAt());
    }
}
