package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;

/** {@code pendingTicket} is set after a password sign-up only; the pending page waits with it. */
public record RegisterResponse(Integer id, String username, Role role,
                               @JsonProperty("isVerified") boolean isVerified,
                               @JsonInclude(JsonInclude.Include.NON_NULL) String pendingTicket) {

    public static RegisterResponse from(User user) {
        return new RegisterResponse(user.getId(), user.getUsername(), user.getRole(), user.isVerified(), null);
    }

    public RegisterResponse withPendingTicket(String ticket) {
        return new RegisterResponse(id, username, role, isVerified, ticket);
    }
}
