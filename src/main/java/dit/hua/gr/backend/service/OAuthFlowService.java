package dit.hua.gr.backend.service;

import dit.hua.gr.backend.config.MailSettings;
import dit.hua.gr.backend.model.OAuthRequest;
import dit.hua.gr.backend.oauth.OAuthProvider;
import dit.hua.gr.backend.oauth.OAuthProviders;
import dit.hua.gr.backend.repository.OAuthRequestRepository;
import dit.hua.gr.backend.repository.OAuthTicketRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.UriComponentsBuilder;

/** The trip to a provider: builds the authorisation request and recognises its single return. */
@Service
public class OAuthFlowService {

    public static final Duration REQUEST_LIFETIME = Duration.ofMinutes(10);

    /** The signed-in account a provider is being added to. */
    public record LinkContext(int userId, UUID sessionId, int tokenVersion) {}

    /** Where to send the browser, and the secret its cookie must hold. */
    public record Start(String authorizationUrl, String browserSecret) {}

    public record Consumed(OAuthRequest request, boolean expired) {}

    private final OAuthRequestRepository requests;
    private final OAuthTicketRepository tickets;
    private final MailSettings settings;
    private final Clock clock;

    public OAuthFlowService(
            OAuthRequestRepository requests, OAuthTicketRepository tickets, MailSettings settings, Clock clock) {
        this.requests = requests;
        this.tickets = tickets;
        this.settings = settings;
        this.clock = clock;
    }

    /** Built from the configured base URL, never from the request, so a forged Host header changes nothing. */
    public String redirectUri(OAuthProvider provider) {
        return settings.link("/api/oauth/" + provider.slug() + "/callback");
    }

    @Transactional
    public Start begin(OAuthProviders.Config config, LinkContext link) {
        Instant now = clock.instant();
        // Abandoned trips are swept whenever a new one starts.
        requests.deleteByExpiresAtBefore(now);
        tickets.deleteByExpiresAtBefore(now);

        String state = PasswordResetTokens.generate();
        String browserSecret = PasswordResetTokens.generate();
        String verifier = PasswordResetTokens.generate();
        String nonce = PasswordResetTokens.generate();
        OAuthRequest request = new OAuthRequest(
                PasswordResetTokens.hash(state),
                PasswordResetTokens.hash(browserSecret),
                config.provider().sessionMethod(),
                verifier,
                nonce,
                now.plus(REQUEST_LIFETIME));
        if (link != null) {
            request.linkTo(link.userId(), link.sessionId(), link.tokenVersion());
        }
        requests.save(request);

        UriComponentsBuilder url = UriComponentsBuilder.fromUriString(config.authorizationUri())
                .queryParam("response_type", "code")
                .queryParam("client_id", config.clientId())
                .queryParam("redirect_uri", redirectUri(config.provider()))
                .queryParam("scope", config.scope())
                .queryParam("state", state)
                .queryParam("code_challenge", challenge(verifier))
                .queryParam("code_challenge_method", "S256");
        if (config.provider() != OAuthProvider.GITHUB) {
            url.queryParam("nonce", nonce).queryParam("prompt", "select_account");
        }
        return new Start(url.encode().build().toUriString(), browserSecret);
    }

    /**
     * Ends the trip that this state belongs to. Only the browser that started it can end it, so someone who learns a
     * state can neither use it nor spoil it.
     */
    @Transactional
    public Optional<Consumed> consume(OAuthProvider provider, String state, String browserSecret) {
        if (state == null || browserSecret == null) {
            return Optional.empty();
        }
        return requests.lockByStateHash(PasswordResetTokens.hash(state))
                .filter(r -> r.getProvider() == provider.sessionMethod())
                .filter(r -> MessageDigest.isEqual(
                        PasswordResetTokens.hash(browserSecret).getBytes(StandardCharsets.US_ASCII),
                        r.getBrowserHash().getBytes(StandardCharsets.US_ASCII)))
                .map(r -> {
                    requests.delete(r);
                    return new Consumed(r, !r.getExpiresAt().isAfter(clock.instant()));
                });
    }

    /** RFC 7636, S256. */
    private static String challenge(String verifier) {
        try {
            return Base64.getUrlEncoder()
                    .withoutPadding()
                    .encodeToString(
                            MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is not available", e);
        }
    }
}
