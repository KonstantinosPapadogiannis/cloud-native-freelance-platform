package dit.hua.gr.backend.model;

import jakarta.persistence.*;
import java.time.Instant;

/** A passkey that signs in to a user. */
@Entity
@Table(
        name = "webauthn_credentials",
        uniqueConstraints =
                @UniqueConstraint(name = "webauthn_credentials_credential_key", columnNames = "credential_id"))
public class Passkey {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Integer userId;

    @Column(name = "credential_id", nullable = false, length = 1400)
    private String credentialId;

    @Column(name = "public_key", nullable = false, length = 65535)
    private byte[] publicKey;

    @Column(name = "signature_count", nullable = false)
    private long signatureCount;

    @Column(name = "uv_initialized", nullable = false)
    private boolean uvInitialized;

    /** Comma-separated transport names the browser reported. */
    @Column(nullable = false, length = 128)
    private String transports;

    @Column(name = "backup_eligible", nullable = false)
    private boolean backupEligible;

    @Column(name = "backup_state", nullable = false)
    private boolean backupState;

    @Column(name = "attestation_object", length = 65535)
    private byte[] attestationObject;

    @Column(name = "attestation_client_data", length = 65535)
    private byte[] attestationClientData;

    @Column(nullable = false, length = 60)
    private String label;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "last_used_at")
    private Instant lastUsedAt;

    protected Passkey() {}

    public Passkey(
            Integer userId,
            String credentialId,
            byte[] publicKey,
            boolean uvInitialized,
            String transports,
            boolean backupEligible,
            byte[] attestationObject,
            byte[] attestationClientData,
            String label,
            Instant createdAt) {
        this.userId = userId;
        this.credentialId = credentialId;
        this.publicKey = publicKey;
        this.uvInitialized = uvInitialized;
        this.transports = transports;
        this.backupEligible = backupEligible;
        this.attestationObject = attestationObject;
        this.attestationClientData = attestationClientData;
        this.label = label;
        this.createdAt = createdAt;
    }

    /** What an authenticator reports each time it is used. */
    public void recordUse(long signatureCount, boolean backupState, Instant at) {
        this.signatureCount = signatureCount;
        this.backupState = backupState;
        this.lastUsedAt = at;
    }

    public void rename(String label) {
        this.label = label;
    }

    public Long getId() {
        return id;
    }

    public Integer getUserId() {
        return userId;
    }

    public String getCredentialId() {
        return credentialId;
    }

    public byte[] getPublicKey() {
        return publicKey;
    }

    public long getSignatureCount() {
        return signatureCount;
    }

    public boolean isUvInitialized() {
        return uvInitialized;
    }

    public String getTransports() {
        return transports;
    }

    public boolean isBackupEligible() {
        return backupEligible;
    }

    public boolean isBackupState() {
        return backupState;
    }

    public byte[] getAttestationObject() {
        return attestationObject;
    }

    public byte[] getAttestationClientData() {
        return attestationClientData;
    }

    public String getLabel() {
        return label;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getLastUsedAt() {
        return lastUsedAt;
    }
}
