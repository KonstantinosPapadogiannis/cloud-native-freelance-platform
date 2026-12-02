package dit.hua.gr.backend.passkey;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Instant;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.web.webauthn.api.AuthenticatorTransport;
import org.springframework.security.web.webauthn.api.Bytes;
import org.springframework.security.web.webauthn.api.CredentialRecord;
import org.springframework.security.web.webauthn.api.ImmutableCredentialRecord;
import org.springframework.security.web.webauthn.api.ImmutablePublicKeyCose;
import org.springframework.security.web.webauthn.api.ImmutablePublicKeyCredentialUserEntity;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialType;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialUserEntity;

class JpaPasskeyStoreIT extends ApiTestBase {

    @Autowired
    private JpaPasskeyStore store;

    @Autowired
    private JpaPasskeyUsers webauthnUsers;

    private final Instant created = Instant.parse("2026-11-01T10:00:00Z");

    private PublicKeyCredentialUserEntity entityFor(User user) {
        PublicKeyCredentialUserEntity entity = ImmutablePublicKeyCredentialUserEntity.builder()
                .id(Bytes.random())
                .name(user.getUsername())
                .displayName(user.getUsername())
                .build();
        webauthnUsers.save(entity);
        return entity;
    }

    private CredentialRecord record(Bytes id, Bytes owner, long count, Instant lastUsed) {
        return ImmutableCredentialRecord.builder()
                .credentialType(PublicKeyCredentialType.PUBLIC_KEY)
                .credentialId(id)
                .userEntityUserId(owner)
                .publicKey(new ImmutablePublicKeyCose(new byte[] {1, 2, 3}))
                .signatureCount(count)
                .uvInitialized(true)
                .transports(Set.of(AuthenticatorTransport.INTERNAL, AuthenticatorTransport.HYBRID))
                .backupEligible(true)
                .backupState(true)
                .attestationObject(new Bytes(new byte[] {4, 5}))
                .attestationClientDataJSON(new Bytes(new byte[] {6}))
                .label("Φορητός")
                .created(created)
                .lastUsed(lastUsed)
                .build();
    }

    @Test
    void savedRecordReadsBackWithEveryField() {
        PublicKeyCredentialUserEntity entity = entityFor(createUser("pk-read", Role.CLIENT, true));
        CredentialRecord saved = record(Bytes.random(), entity.getId(), 7, created);

        store.save(saved);

        CredentialRecord read = store.findByCredentialId(saved.getCredentialId());
        assertThat(read).usingRecursiveComparison().isEqualTo(saved);
        assertThat(store.findByUserId(entity.getId())).hasSize(1);
        store.delete(saved.getCredentialId());
        assertThat(store.findByCredentialId(saved.getCredentialId())).isNull();
    }

    @Test
    void savingTheSameCredentialUpdatesCounterAndLastUse() {
        PublicKeyCredentialUserEntity entity = entityFor(createUser("pk-update", Role.CLIENT, true));
        Bytes id = Bytes.random();
        store.save(record(id, entity.getId(), 1, created));

        Instant later = created.plusSeconds(60);
        store.save(record(id, entity.getId(), 2, later));

        assertThat(store.findByUserId(entity.getId())).singleElement().satisfies(read -> {
            assertThat(read.getSignatureCount()).isEqualTo(2);
            assertThat(read.getLastUsed()).isEqualTo(later);
        });
    }

    @Test
    void aCredentialIdNeverChangesHandsBetweenAccounts() {
        PublicKeyCredentialUserEntity owner = entityFor(createUser("pk-holder", Role.CLIENT, true));
        PublicKeyCredentialUserEntity other = entityFor(createUser("pk-claimer", Role.CLIENT, true));
        Bytes id = Bytes.random();
        store.save(record(id, owner.getId(), 1, created));

        assertThatThrownBy(() -> store.save(record(id, other.getId(), 9, created.plusSeconds(60))))
                .isInstanceOf(IllegalArgumentException.class);

        assertThat(store.findByCredentialId(id).getSignatureCount()).isEqualTo(1);
        assertThat(store.findByUserId(other.getId())).isEmpty();
    }

    @Test
    void userEntityFollowsARenamedUser() {
        User user = createUser("pk-rename", Role.CLIENT, true);
        PublicKeyCredentialUserEntity entity = entityFor(user);
        user.setUsername(user.getUsername() + "-new");
        users.save(user);

        assertThat(webauthnUsers.findByUsername(user.getUsername()).getId()).isEqualTo(entity.getId());
        assertThat(webauthnUsers.findById(entity.getId()).getName()).isEqualTo(user.getUsername());
        assertThat(webauthnUsers.findByUsername("nobody")).isNull();
    }
}
