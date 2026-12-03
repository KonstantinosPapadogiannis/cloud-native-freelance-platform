package dit.hua.gr.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import dit.hua.gr.backend.util.NameKeys;
import jakarta.persistence.*;
import java.util.Collection;
import java.util.List;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

@Entity
@Table(name = "users")
public class User implements UserDetails {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id")
    private Integer id;

    @Column(name = "username", unique = true, nullable = false)
    private String username;

    @Column(name = "email", unique = true, nullable = false)
    private String email;

    /** Null for accounts that only sign in through a provider. Never serialised. */
    @JsonIgnore
    @Column(name = "password")
    private String password;

    /** True only when a provider vouched for the address at sign-up. */
    @Column(name = "email_verified", nullable = false)
    private boolean emailVerified = false;

    @Enumerated(value = EnumType.STRING)
    @Column(name = "role", nullable = false)
    private Role role = Role.CLIENT;

    @Column(name = "is_verified", nullable = false)
    private boolean isVerified = false;

    @JsonIgnore
    @Column(name = "chat_email_enabled", nullable = false)
    private boolean chatEmailEnabled = true;

    @Column(name = "created_at")
    private java.time.Instant createdAt;

    @Column(name = "verification_reason", length = 1000)
    private String verificationReason;

    /** Optional profile photo (a {@code public/img-<uuid>.<ext>} key). Only clients use it today. */
    @Column(name = "avatar_key", length = 200)
    private String avatarKey;

    /** Optional name to show instead of the username. Freelancers use their profile's name. */
    @Column(name = "display_name", length = 80)
    private String displayName;

    /** {@link NameKeys#of} the username and the display name, kept in step on every write. */
    @JsonIgnore
    @Column(name = "username_key", nullable = false, length = NameKeys.MAX_LENGTH)
    private String usernameKey;

    @JsonIgnore
    @Column(name = "display_name_key", length = NameKeys.MAX_LENGTH)
    private String displayNameKey;

    /** Bumped when the password is reset; JWTs issued under an older value are rejected. */
    @Column(name = "token_version", nullable = false)
    private int tokenVersion = 0;

    @OneToMany(mappedBy = "client", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<Project> projects;

    @OneToMany(mappedBy = "freelancer", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<Application> applications;

    @OneToOne(mappedBy = "user", cascade = CascadeType.REMOVE)
    private FreelancerProfile profile;

    public String getAvatarKey() {
        return avatarKey;
    }

    public void setAvatarKey(String avatarKey) {
        this.avatarKey = avatarKey;
    }

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }

    /** The name to show to people: the freelancer profile's, else the account's own, else the username. */
    public String publicName() {
        if (profile != null && profile.getDisplayName() != null) {
            return profile.getDisplayName();
        }
        return displayName != null ? displayName : username;
    }

    /** The photo that goes with {@link #publicName()}, or null when none was uploaded. */
    public String publicAvatarKey() {
        if (profile != null && profile.getAvatarKey() != null) {
            return profile.getAvatarKey();
        }
        return avatarKey;
    }

    public boolean isEmailVerified() {
        return emailVerified;
    }

    public void setEmailVerified(boolean emailVerified) {
        this.emailVerified = emailVerified;
    }

    public int getTokenVersion() {
        return tokenVersion;
    }

    public void setTokenVersion(int tokenVersion) {
        this.tokenVersion = tokenVersion;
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

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isAccountNonLocked() {
        return true;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return isVerified;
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

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return role != null
                ? List.of(new SimpleGrantedAuthority("ROLE_" + role.name()))
                : List.of(); // Return empty list if role is null
    }

    public String getPassword() {
        return password;
    }

    public void setPassword(String password) {
        this.password = password;
    }

    public Role getRole() {
        return role;
    }

    public void setRole(Role role) {
        this.role = role;
    }

    public List<Project> getProjects() {
        return projects;
    }

    public void setProjects(List<Project> projects) {
        this.projects = projects;
    }

    public List<Application> getApplications() {
        return applications;
    }

    public void setApplications(List<Application> applications) {
        this.applications = applications;
    }

    public void setVerified(boolean verified) {
        isVerified = verified;
    }

    public boolean isVerified() {
        return isVerified;
    }

    public java.time.Instant getCreatedAt() {
        return createdAt;
    }

    public String getVerificationReason() {
        return verificationReason;
    }

    public void setVerificationReason(String verificationReason) {
        this.verificationReason = verificationReason;
    }

    public String getUsernameKey() {
        return usernameKey;
    }

    public String getDisplayNameKey() {
        return displayNameKey;
    }

    @PrePersist
    @PreUpdate
    private void beforeWrite() {
        usernameKey = NameKeys.of(username);
        displayNameKey = displayName == null ? null : NameKeys.of(displayName);
        if (createdAt == null) {
            createdAt = java.time.Instant.now();
        }
        if (role == null) {
            throw new IllegalStateException("Role cannot be null");
        }
    }

    @JsonIgnore
    public boolean isChatEmailEnabled() {
        return chatEmailEnabled;
    }

    public void setChatEmailEnabled(boolean chatEmailEnabled) {
        this.chatEmailEnabled = chatEmailEnabled;
    }
}
