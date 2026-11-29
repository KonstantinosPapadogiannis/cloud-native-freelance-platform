package dit.hua.gr.backend.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.AuthenticationResponse;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.model.WebauthnChallenge;
import dit.hua.gr.backend.model.WebauthnChallenge.Purpose;
import dit.hua.gr.backend.passkey.PasskeyChallenges;
import dit.hua.gr.backend.passkey.PasskeyJson;
import dit.hua.gr.backend.passkey.RelyingParty;
import dit.hua.gr.backend.repository.PasskeyRepository;
import dit.hua.gr.backend.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.web.webauthn.api.AuthenticatorAssertionResponse;
import org.springframework.security.web.webauthn.api.Bytes;
import org.springframework.security.web.webauthn.api.CredentialRecord;
import org.springframework.security.web.webauthn.api.PublicKeyCredential;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialRequestOptions;
import org.springframework.security.web.webauthn.api.UserVerificationRequirement;
import org.springframework.security.web.webauthn.management.RelyingPartyAuthenticationRequest;
import org.springframework.security.web.webauthn.management.UserCredentialRepository;
import org.springframework.security.web.webauthn.management.WebAuthnRelyingPartyOperations;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;

/** Signing in with a passkey. The credential names its own account, so no username is asked for. */
@Service
public class PasskeySignInService {

    private final WebAuthnRelyingPartyOperations operations;
    private final UserCredentialRepository credentials;
    private final PasskeyChallenges challenges;
    private final PasskeyJson json;
    private final PasskeyRepository passkeys;
    private final UserRepository users;
    private final AuthSessionService sessions;
    private final TransactionTemplate transaction;
    private final RelyingParty relyingParty;

    public PasskeySignInService(WebAuthnRelyingPartyOperations operations, UserCredentialRepository credentials,
                                PasskeyChallenges challenges, PasskeyJson json, PasskeyRepository passkeys,
                                UserRepository users, AuthSessionService sessions, TransactionTemplate transaction,
                                RelyingParty relyingParty) {
        this.operations = operations;
        this.credentials = credentials;
        this.challenges = challenges;
        this.json = json;
        this.passkeys = passkeys;
        this.users = users;
        this.sessions = sessions;
        this.transaction = transaction;
        this.relyingParty = relyingParty;
    }

    public PasskeyService.Ceremony begin() {
        // Built here: Spring's own method stores a user entity for an anonymous caller.
        PublicKeyCredentialRequestOptions options = requestOptions(Bytes.random());
        String ticket = challenges.issue(Purpose.SIGN_IN, options.getChallenge(), null, null, null);
        return new PasskeyService.Ceremony(ticket, json.write(options));
    }

    public AuthenticationResponse signIn(String ticket, JsonNode credential) {
        // Its own transaction: the challenge is spent even if the rest fails.
        WebauthnChallenge challenge = challenges.consume(ticket, Purpose.SIGN_IN)
                .orElseThrow(PasskeySignInService::failed);
        PublicKeyCredential<AuthenticatorAssertionResponse> parsed = parse(credential);
        // Only the owner's id is kept from this read; the record is read again under the lock.
        int ownerId = passkeys.findByCredentialId(parsed.getRawId().toBase64UrlString())
                .orElseThrow(PasskeySignInService::unknown)
                .getUserId();
        return transaction.execute(status -> {
            // Locked, so that a removal or a password reset cannot run between the checks and the session.
            User user = users.lockById(ownerId).orElseThrow(PasskeySignInService::unknown);
            CredentialRecord stored = credentials.findByCredentialId(parsed.getRawId());
            if (stored == null) {
                throw unknown();
            }
            // Spring Security does not compare the handle the authenticator returns with the credential's owner.
            if (!stored.getUserEntityUserId().equals(parsed.getResponse().getUserHandle())) {
                throw failed();
            }
            try {
                operations.authenticate(new RelyingPartyAuthenticationRequest(
                        requestOptions(Bytes.fromBase64(challenge.getChallenge())), parsed));
            } catch (RuntimeException e) {
                throw failed();
            }
            if (!user.isVerified()) {
                throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.ACCOUNT_PENDING,
                        "Account is awaiting approval");
            }
            return new AuthenticationResponse(sessions.start(user, SessionMethod.PASSKEY), user.getRole(), true);
        });
    }

    private PublicKeyCredential<AuthenticatorAssertionResponse> parse(JsonNode credential) {
        try {
            PublicKeyCredential<AuthenticatorAssertionResponse> parsed = json.read(credential, new TypeReference<>() {
            });
            if (parsed == null || parsed.getRawId() == null || parsed.getResponse() == null) {
                throw failed();
            }
            return parsed;
        } catch (IOException | IllegalArgumentException e) {
            throw failed();
        }
    }

    private PublicKeyCredentialRequestOptions requestOptions(Bytes challenge) {
        return PublicKeyCredentialRequestOptions.builder()
                .challenge(challenge)
                .rpId(relyingParty.id())
                .timeout(PasskeyChallenges.LIFETIME)
                .userVerification(UserVerificationRequirement.REQUIRED)
                .build();
    }

    private static ApiException unknown() {
        return new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.PASSKEY_UNKNOWN,
                "No account has this passkey");
    }

    private static ApiException failed() {
        return new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.PASSKEY_FAILED,
                "The passkey sign-in failed");
    }
}
