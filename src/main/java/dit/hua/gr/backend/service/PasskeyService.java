package dit.hua.gr.backend.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.config.PasskeyConfig;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Passkey;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.model.WebauthnChallenge;
import dit.hua.gr.backend.model.WebauthnChallenge.Purpose;
import dit.hua.gr.backend.passkey.JpaPasskeyUsers;
import dit.hua.gr.backend.passkey.PasskeyChallenges;
import dit.hua.gr.backend.passkey.PasskeyJson;
import dit.hua.gr.backend.passkey.RelyingParty;
import dit.hua.gr.backend.repository.PasskeyRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.web.webauthn.api.AttestationConveyancePreference;
import org.springframework.security.web.webauthn.api.AuthenticatorAttestationResponse;
import org.springframework.security.web.webauthn.api.Bytes;
import org.springframework.security.web.webauthn.api.PublicKeyCredential;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialCreationOptions;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialParameters;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialRpEntity;
import org.springframework.security.web.webauthn.management.ImmutablePublicKeyCredentialCreationOptionsRequest;
import org.springframework.security.web.webauthn.management.ImmutableRelyingPartyRegistrationRequest;
import org.springframework.security.web.webauthn.management.RelyingPartyPublicKey;
import org.springframework.security.web.webauthn.management.UserCredentialRepository;
import org.springframework.security.web.webauthn.management.WebAuthnRelyingPartyOperations;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** Adding, renaming and removing the passkeys of a signed-in user. */
@Service
public class PasskeyService {

    public record PasskeyView(Long id, String name, Instant createdAt, Instant lastUsedAt) {
        static PasskeyView of(Passkey passkey) {
            // A new record's last use equals its creation until it first signs in.
            Instant used = passkey.getLastUsedAt();
            return new PasskeyView(
                    passkey.getId(),
                    passkey.getLabel(),
                    passkey.getCreatedAt(),
                    used == null || used.equals(passkey.getCreatedAt()) ? null : used);
        }
    }

    /** What the browser needs to run a ceremony. */
    public record Ceremony(String ticket, JsonNode publicKey) {}

    private final WebAuthnRelyingPartyOperations operations;
    private final UserCredentialRepository credentials;
    private final JpaPasskeyUsers webauthnUsers;
    private final PasskeyChallenges challenges;
    private final PasskeyJson json;
    private final PasskeyRepository passkeys;
    private final UserRepository users;
    private final AccountSecurityService accounts;
    private final AuthSessionService sessions;
    private final SecurityNotifier notifier;
    private final TransactionTemplate transaction;
    private final RelyingParty relyingParty;

    public PasskeyService(
            WebAuthnRelyingPartyOperations operations,
            UserCredentialRepository credentials,
            JpaPasskeyUsers webauthnUsers,
            PasskeyChallenges challenges,
            PasskeyJson json,
            PasskeyRepository passkeys,
            UserRepository users,
            AccountSecurityService accounts,
            AuthSessionService sessions,
            SecurityNotifier notifier,
            TransactionTemplate transaction,
            RelyingParty relyingParty) {
        this.operations = operations;
        this.credentials = credentials;
        this.webauthnUsers = webauthnUsers;
        this.challenges = challenges;
        this.json = json;
        this.passkeys = passkeys;
        this.users = users;
        this.accounts = accounts;
        this.sessions = sessions;
        this.notifier = notifier;
        this.transaction = transaction;
        this.relyingParty = relyingParty;
    }

    @Transactional
    public Ceremony beginRegistration(int userId, UUID sid) {
        // Locked, so that two first ceremonies cannot both create the account's WebAuthn identity.
        User user = users.lockById(userId).orElseThrow();
        accounts.requireRecentSignIn(sid);
        PublicKeyCredentialCreationOptions options = operations.createPublicKeyCredentialCreationOptions(
                new ImmutablePublicKeyCredentialCreationOptionsRequest(
                        UsernamePasswordAuthenticationToken.authenticated(user.getUsername(), null, List.of())));
        String ticket =
                challenges.issue(Purpose.REGISTRATION, options.getChallenge(), userId, sid, user.getTokenVersion());
        return new Ceremony(ticket, json.write(options));
    }

    public PasskeyView finishRegistration(int userId, UUID sid, String ticket, String name, JsonNode credential) {
        accounts.requireRecentSignIn(sid);
        // Its own transaction: the challenge is spent even if the rest fails.
        WebauthnChallenge challenge =
                challenges.consume(ticket, Purpose.REGISTRATION).orElseThrow(PasskeyService::registrationFailed);
        return transaction.execute(status -> {
            // Locked, so that a password reset cannot run between the checks and the new passkey.
            User user = users.lockById(userId).orElseThrow();
            if (!challenge.getUserId().equals(userId)
                    || !challenge.getSessionId().equals(sid)
                    || challenge.getTokenVersion() != user.getTokenVersion()
                    || sessions.state(sid, userId) != AuthSessionService.SessionState.ACTIVE) {
                throw registrationFailed();
            }
            PublicKeyCredential<AuthenticatorAttestationResponse> parsed = parse(credential);
            Bytes credentialId = parsed.getRawId();
            if (credentials.findByCredentialId(credentialId) != null) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        ErrorCode.PASSKEY_ALREADY_REGISTERED,
                        "This passkey is already registered");
            }
            try {
                operations.registerCredential(new ImmutableRelyingPartyRegistrationRequest(
                        creationOptions(user, challenge), new RelyingPartyPublicKey(parsed, name)));
            } catch (RuntimeException e) {
                throw registrationFailed();
            }
            Passkey saved = passkeys.findByCredentialId(credentialId.toBase64UrlString())
                    .orElseThrow();
            notifier.passkeyAdded(user, name);
            return PasskeyView.of(saved);
        });
    }

    @Transactional
    public void rename(int userId, long id, String name) {
        owned(userId, id).rename(name);
    }

    @Transactional
    public void remove(int userId, UUID sid, long id) {
        // Locked before counting, so that two removals cannot both see the other method still there.
        User user = users.lockById(userId).orElseThrow();
        accounts.requireRecentSignIn(sid);
        Passkey passkey = owned(userId, id);
        if (accounts.isLastMethod(user)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorCode.LAST_SIGN_IN_METHOD,
                    "This is the only way to sign in to the account");
        }
        passkeys.delete(passkey);
        // A session does not record which passkey opened it, so all of them end except the one asking.
        sessions.revokeOpenedWith(userId, SessionMethod.PASSKEY, sid);
        notifier.passkeyRemoved(user, passkey.getLabel());
    }

    private Passkey owned(int userId, long id) {
        return passkeys.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such passkey"));
    }

    private PublicKeyCredential<AuthenticatorAttestationResponse> parse(JsonNode credential) {
        try {
            PublicKeyCredential<AuthenticatorAttestationResponse> parsed =
                    json.read(credential, new TypeReference<>() {});
            if (parsed == null || parsed.getRawId() == null || parsed.getResponse() == null) {
                throw registrationFailed();
            }
            return parsed;
        } catch (java.io.IOException | IllegalArgumentException e) {
            throw registrationFailed();
        }
    }

    /** The parts of the options the verification reads, rebuilt around the stored challenge. */
    private PublicKeyCredentialCreationOptions creationOptions(User user, WebauthnChallenge challenge) {
        return PublicKeyCredentialCreationOptions.builder()
                .rp(PublicKeyCredentialRpEntity.builder()
                        .id(relyingParty.id())
                        .name("ErgoHub")
                        .build())
                .user(webauthnUsers.findByUsername(user.getUsername()))
                .challenge(Bytes.fromBase64(challenge.getChallenge()))
                .pubKeyCredParams(
                        PublicKeyCredentialParameters.EdDSA,
                        PublicKeyCredentialParameters.ES256,
                        PublicKeyCredentialParameters.RS256)
                .authenticatorSelection(PasskeyConfig.SELECTION)
                .attestation(AttestationConveyancePreference.NONE)
                .build();
    }

    private static ApiException registrationFailed() {
        return new ApiException(
                HttpStatus.BAD_REQUEST, ErrorCode.PASSKEY_REGISTRATION_FAILED, "The passkey could not be added");
    }
}
