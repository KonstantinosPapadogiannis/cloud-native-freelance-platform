package dit.hua.gr.backend.dto;

import dit.hua.gr.backend.model.Role;

public class UserDTO {
    private Integer id;
    private String username;
    private String email;
    private Role role;
    private boolean verified;
    /** The name shown to people; the username when the account never chose one. */
    private String displayName;
    /** Null when no photo was uploaded. */
    private String avatarUrl;

    public UserDTO() {}

    public UserDTO(
            Integer id,
            String username,
            String email,
            Role role,
            Boolean verified,
            String displayName,
            String avatarUrl) {
        this.id = id;
        this.username = username;
        this.email = email;
        this.role = role;
        this.verified = verified;
        this.displayName = displayName;
        this.avatarUrl = avatarUrl;
    }

    public String getDisplayName() {
        return displayName;
    }

    public String getAvatarUrl() {
        return avatarUrl;
    }

    public Integer getId() {
        return id;
    }

    public void setId(Integer id) {
        this.id = id;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public Role getRole() {
        return role;
    }

    public void setRole(Role role) {
        this.role = role;
    }

    public Boolean getVerified() {
        return verified;
    }

    public void setVerified(Boolean verified) {
        this.verified = verified;
    }
}
