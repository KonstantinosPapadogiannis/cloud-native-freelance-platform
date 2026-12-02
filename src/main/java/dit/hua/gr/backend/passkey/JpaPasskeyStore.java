package dit.hua.gr.backend.passkey;

import dit.hua.gr.backend.model.Passkey;
import dit.hua.gr.backend.model.WebauthnUser;
import dit.hua.gr.backend.repository.PasskeyRepository;
import dit.hua.gr.backend.repository.WebauthnUserRepository;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.security.web.webauthn.api.AuthenticatorTransport;
import org.springframework.security.web.webauthn.api.Bytes;
import org.springframework.security.web.webauthn.api.CredentialRecord;
import org.springframework.security.web.webauthn.api.ImmutableCredentialRecord;
import org.springframework.security.web.webauthn.api.ImmutablePublicKeyCose;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialType;
import org.springframework.security.web.webauthn.management.UserCredentialRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Passkeys behind the interface Spring Security verifies against. */
@Component
@Transactional
public class JpaPasskeyStore implements UserCredentialRepository {

    private final PasskeyRepository passkeys;
    private final WebauthnUserRepository webauthnUsers;

    public JpaPasskeyStore(PasskeyRepository passkeys, WebauthnUserRepository webauthnUsers) {
        this.passkeys = passkeys;
        this.webauthnUsers = webauthnUsers;
    }

    @Override
    public void delete(Bytes credentialId) {
        passkeys.deleteByCredentialId(credentialId.toBase64UrlString());
    }

    @Override
    public void save(CredentialRecord record) {
        String credentialId = record.getCredentialId().toBase64UrlString();
        Integer userId = webauthnUsers
                .findByHandle(record.getUserEntityUserId().toBase64UrlString())
                .orElseThrow()
                .getUserId();
        Passkey passkey = passkeys.findByCredentialId(credentialId).orElse(null);
        if (passkey != null && !passkey.getUserId().equals(userId)) {
            // Registration refuses a known id first; this also covers two registrations racing each other.
            throw new IllegalArgumentException("The credential belongs to another account");
        }
        if (passkey == null) {
            passkey = new Passkey(
                    userId,
                    credentialId,
                    record.getPublicKey().getBytes(),
                    record.isUvInitialized(),
                    record.getTransports().stream()
                            .map(AuthenticatorTransport::getValue)
                            .sorted()
                            .collect(Collectors.joining(",")),
                    record.isBackupEligible(),
                    bytes(record.getAttestationObject()),
                    bytes(record.getAttestationClientDataJSON()),
                    record.getLabel(),
                    record.getCreated());
        }
        passkey.recordUse(record.getSignatureCount(), record.isBackupState(), record.getLastUsed());
        passkeys.save(passkey);
    }

    @Override
    @Transactional(readOnly = true)
    public CredentialRecord findByCredentialId(Bytes credentialId) {
        return passkeys.findByCredentialId(credentialId.toBase64UrlString())
                .map(this::record)
                .orElse(null);
    }

    @Override
    @Transactional(readOnly = true)
    public List<CredentialRecord> findByUserId(Bytes userId) {
        return webauthnUsers
                .findByHandle(userId.toBase64UrlString())
                .map(user -> passkeys.findByUserIdOrderByCreatedAt(user.getUserId()).stream()
                        .map(this::record)
                        .toList())
                .orElse(List.of());
    }

    private CredentialRecord record(Passkey passkey) {
        WebauthnUser owner = webauthnUsers.findById(passkey.getUserId()).orElseThrow();
        return ImmutableCredentialRecord.builder()
                .credentialType(PublicKeyCredentialType.PUBLIC_KEY)
                .credentialId(Bytes.fromBase64(passkey.getCredentialId()))
                .userEntityUserId(Bytes.fromBase64(owner.getHandle()))
                .publicKey(new ImmutablePublicKeyCose(passkey.getPublicKey()))
                .signatureCount(passkey.getSignatureCount())
                .uvInitialized(passkey.isUvInitialized())
                .transports(Arrays.stream(passkey.getTransports().split(","))
                        .filter(name -> !name.isEmpty())
                        .map(AuthenticatorTransport::valueOf)
                        .collect(Collectors.toSet()))
                .backupEligible(passkey.isBackupEligible())
                .backupState(passkey.isBackupState())
                .attestationObject(bytes(passkey.getAttestationObject()))
                .attestationClientDataJSON(bytes(passkey.getAttestationClientData()))
                .label(passkey.getLabel())
                .created(passkey.getCreatedAt())
                .lastUsed(passkey.getLastUsedAt())
                .build();
    }

    private static byte[] bytes(Bytes value) {
        return value == null ? null : value.getBytes();
    }

    private static Bytes bytes(byte[] value) {
        return value == null ? null : new Bytes(value);
    }
}
