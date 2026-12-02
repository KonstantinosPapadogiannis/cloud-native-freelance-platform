package dit.hua.gr.backend.support;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.cbor.CBORFactory;
import com.fasterxml.jackson.dataformat.cbor.CBORGenerator;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What a browser and a discoverable ES256 passkey would do with the options the server sends: one credential,
 * attestation "none". The public fields let a test misbehave.
 */
public class SoftwareAuthenticator {

    private static final int USER_PRESENT = 0x01;
    private static final int USER_VERIFIED = 0x04;
    private static final int ATTESTED_DATA = 0x40;
    private static final ObjectMapper JSON = new ObjectMapper();

    public String origin;
    public boolean userVerified = true;
    /** The counter reported by the next assertion; it grows by one after each. */
    public long counter = 1;
    /** Base64url user handle returned with assertions; null leaves it out. */
    public String userHandle;

    private final String rpId;
    private final byte[] credentialId = new byte[32];
    private final KeyPair keys;

    public SoftwareAuthenticator(String origin, String rpId) {
        this.origin = origin;
        this.rpId = rpId;
        new SecureRandom().nextBytes(credentialId);
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
            generator.initialize(new ECGenParameterSpec("secp256r1"));
            keys = generator.generateKeyPair();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    public String credentialId() {
        return encode(credentialId);
    }

    /** The credential JSON answering creation options. */
    public String create(JsonNode publicKey) {
        userHandle = publicKey.path("user").path("id").asText();
        byte[] clientData = clientData("webauthn.create", publicKey);
        byte[] attestation = cbor(out -> {
            out.writeStartObject();
            out.writeStringField("fmt", "none");
            out.writeFieldName("attStmt");
            out.writeStartObject();
            out.writeEndObject();
            out.writeBinaryField("authData", attestedData());
            out.writeEndObject();
        });
        return credential(Map.of(
                "clientDataJSON", encode(clientData),
                "attestationObject", encode(attestation),
                "transports", List.of("internal")));
    }

    /** The credential JSON answering request options. */
    public String get(JsonNode publicKey) {
        byte[] clientData = clientData("webauthn.get", publicKey);
        byte[] authData = header(USER_PRESENT, counter++).array();
        try {
            Signature signer = Signature.getInstance("SHA256withECDSA");
            signer.initSign(keys.getPrivate());
            signer.update(authData);
            signer.update(sha256(clientData));
            Map<String, Object> response = new LinkedHashMap<>();
            response.put("clientDataJSON", encode(clientData));
            response.put("authenticatorData", encode(authData));
            response.put("signature", encode(signer.sign()));
            if (userHandle != null) {
                response.put("userHandle", userHandle);
            }
            return credential(response);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private String credential(Map<String, Object> response) {
        Map<String, Object> credential = new LinkedHashMap<>();
        credential.put("id", credentialId());
        credential.put("rawId", credentialId());
        credential.put("type", "public-key");
        credential.put("response", response);
        credential.put("clientExtensionResults", Map.of());
        credential.put("authenticatorAttachment", "platform");
        try {
            return JSON.writeValueAsString(credential);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private byte[] clientData(String type, JsonNode publicKey) {
        try {
            return JSON.writeValueAsBytes(Map.of(
                    "type",
                    type,
                    "challenge",
                    publicKey.path("challenge").asText(),
                    "origin",
                    origin,
                    "crossOrigin",
                    false));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    /** rpIdHash, flags and counter, with room for nothing else. */
    private ByteBuffer header(int flags, long count) {
        int all = flags | (userVerified ? USER_VERIFIED : 0);
        return ByteBuffer.allocate(37)
                .put(sha256(rpId.getBytes(StandardCharsets.UTF_8)))
                .put((byte) all)
                .putInt((int) count);
    }

    private byte[] attestedData() {
        ECPublicKey key = (ECPublicKey) keys.getPublic();
        byte[] cose = cbor(out -> {
            out.writeStartObject();
            out.writeFieldId(1); // key type: EC2
            out.writeNumber(2);
            out.writeFieldId(3); // algorithm: ES256
            out.writeNumber(-7);
            out.writeFieldId(-1); // curve: P-256
            out.writeNumber(1);
            out.writeFieldId(-2);
            out.writeBinary(unsigned32(key.getW().getAffineX()));
            out.writeFieldId(-3);
            out.writeBinary(unsigned32(key.getW().getAffineY()));
            out.writeEndObject();
        });
        byte[] header = header(USER_PRESENT | ATTESTED_DATA, 0).array();
        return ByteBuffer.allocate(header.length + 16 + 2 + credentialId.length + cose.length)
                .put(header)
                .put(new byte[16])
                .putShort((short) credentialId.length)
                .put(credentialId)
                .put(cose)
                .array();
    }

    private interface CborBody {
        void write(CBORGenerator out) throws IOException;
    }

    private static byte[] cbor(CborBody body) {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (CBORGenerator out = new CBORFactory().createGenerator(bytes)) {
            body.write(out);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        return bytes.toByteArray();
    }

    private static byte[] unsigned32(BigInteger value) {
        byte[] raw = value.toByteArray();
        byte[] out = new byte[32];
        int length = Math.min(raw.length, 32);
        System.arraycopy(raw, raw.length - length, out, 32 - length, length);
        return Arrays.copyOf(out, 32);
    }

    private static byte[] sha256(byte[] data) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(data);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String encode(byte[] data) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(data);
    }
}
