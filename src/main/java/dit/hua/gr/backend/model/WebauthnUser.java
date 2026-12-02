package dit.hua.gr.backend.model;

import jakarta.persistence.*;

/** The random identifier an account is known by on authenticators. */
@Entity
@Table(
        name = "webauthn_users",
        uniqueConstraints = @UniqueConstraint(name = "webauthn_users_handle_key", columnNames = "handle"))
public class WebauthnUser {

    @Id
    @Column(name = "user_id")
    private Integer userId;

    @Column(nullable = false, length = 128)
    private String handle;

    protected WebauthnUser() {}

    public WebauthnUser(Integer userId, String handle) {
        this.userId = userId;
        this.handle = handle;
    }

    public Integer getUserId() {
        return userId;
    }

    public String getHandle() {
        return handle;
    }
}
