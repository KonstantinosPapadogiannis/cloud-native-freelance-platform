package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;

import com.fasterxml.jackson.annotation.JsonProperty;

public record RegisterResponse(Integer id, String username, Role role,
                               @JsonProperty("isVerified") boolean isVerified) {

    public static RegisterResponse from(User user) {
        return new RegisterResponse(user.getId(), user.getUsername(), user.getRole(), user.isVerified());
    }
}
