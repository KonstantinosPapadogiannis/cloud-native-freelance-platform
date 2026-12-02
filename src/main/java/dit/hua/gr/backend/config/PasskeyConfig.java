package dit.hua.gr.backend.config;

import dit.hua.gr.backend.passkey.JpaPasskeyStore;
import dit.hua.gr.backend.passkey.JpaPasskeyUsers;
import dit.hua.gr.backend.passkey.RelyingParty;
import dit.hua.gr.backend.service.RequestRateLimiter;
import java.time.Clock;
import java.time.Duration;
import java.util.Set;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.web.webauthn.api.AuthenticatorSelectionCriteria;
import org.springframework.security.web.webauthn.api.PublicKeyCredentialRpEntity;
import org.springframework.security.web.webauthn.api.ResidentKeyRequirement;
import org.springframework.security.web.webauthn.api.UserVerificationRequirement;
import org.springframework.security.web.webauthn.management.WebAuthnRelyingPartyOperations;
import org.springframework.security.web.webauthn.management.Webauthn4JRelyingPartyOperations;

@Configuration
public class PasskeyConfig {

    /** A discoverable credential that always verifies its owner, so it signs in without a username. */
    public static final AuthenticatorSelectionCriteria SELECTION = AuthenticatorSelectionCriteria.builder()
            .residentKey(ResidentKeyRequirement.REQUIRED)
            .userVerification(UserVerificationRequirement.REQUIRED)
            .build();

    @Bean
    public RelyingParty relyingParty(MailSettings settings) {
        return RelyingParty.from(settings.link("/"));
    }

    /** Sign-in requests per client address; a ceremony takes two. A replica counts its own. */
    @Bean
    public RequestRateLimiter passkeyLimiter(Clock clock) {
        return new RequestRateLimiter(60, Duration.ofMinutes(10), clock);
    }

    @Bean
    public WebAuthnRelyingPartyOperations webAuthnOperations(
            JpaPasskeyUsers webauthnUsers, JpaPasskeyStore store, RelyingParty relyingParty) {
        Webauthn4JRelyingPartyOperations operations = new Webauthn4JRelyingPartyOperations(
                webauthnUsers,
                store,
                PublicKeyCredentialRpEntity.builder()
                        .id(relyingParty.id())
                        .name("ErgoHub")
                        .build(),
                Set.of(relyingParty.origin()));
        operations.setCustomizeCreationOptions(options -> options.authenticatorSelection(SELECTION));
        return operations;
    }
}
