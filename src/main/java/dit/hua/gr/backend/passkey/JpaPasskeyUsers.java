package dit.hua.gr.backend.passkey;

import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.model.WebauthnUser;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.repository.WebauthnUserRepository;
import org.springframework.security.web.webauthn.api.Bytes;
import org.springframework.security.web.webauthn.api.ImmutablePublicKeyCredentialUserEntity;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialUserEntity;
import org.springframework.security.web.webauthn.management.PublicKeyCredentialUserEntityRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** WebAuthn identities, tied to the user id so that renaming an account keeps its passkeys. */
@Component
@Transactional
public class JpaPasskeyUsers implements PublicKeyCredentialUserEntityRepository {

    private final WebauthnUserRepository webauthnUsers;
    private final UserRepository users;

    public JpaPasskeyUsers(WebauthnUserRepository webauthnUsers, UserRepository users) {
        this.webauthnUsers = webauthnUsers;
        this.users = users;
    }

    @Override
    public PublicKeyCredentialUserEntity findById(Bytes id) {
        return webauthnUsers
                .findByHandle(id.toBase64UrlString())
                .flatMap(known -> users.findById(known.getUserId()).map(user -> entity(known, user)))
                .orElse(null);
    }

    @Override
    public PublicKeyCredentialUserEntity findByUsername(String username) {
        return users.findByUsername(username)
                .flatMap(user -> webauthnUsers.findById(user.getId()).map(known -> entity(known, user)))
                .orElse(null);
    }

    @Override
    public void save(PublicKeyCredentialUserEntity userEntity) {
        User user = users.findByUsername(userEntity.getName()).orElseThrow();
        webauthnUsers.save(new WebauthnUser(user.getId(), userEntity.getId().toBase64UrlString()));
    }

    @Override
    public void delete(Bytes id) {
        webauthnUsers.findByHandle(id.toBase64UrlString()).ifPresent(webauthnUsers::delete);
    }

    private static PublicKeyCredentialUserEntity entity(WebauthnUser known, User user) {
        return ImmutablePublicKeyCredentialUserEntity.builder()
                .id(Bytes.fromBase64(known.getHandle()))
                .name(user.getUsername())
                .displayName(user.getUsername())
                .build();
    }
}
