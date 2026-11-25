package dit.hua.gr.backend.model;

import com.fasterxml.jackson.annotation.JsonProperty;

public class AuthenticationResponse {

    private final String token;
    private final Role role;
    private final boolean verified;

    public AuthenticationResponse(String token, Role role, boolean verified) {
        this.token = token;
        this.role = role;
        this.verified = verified;
    }

    public String getToken() {
        return token;
    }

    public Role getRole() {
        return role;
    }

    @JsonProperty("isVerified")
    public boolean isVerified() {
        return verified;
    }

}
