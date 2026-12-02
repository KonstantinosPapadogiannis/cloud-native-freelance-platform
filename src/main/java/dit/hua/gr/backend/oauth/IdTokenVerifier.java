package dit.hua.gr.backend.oauth;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Jwk;
import io.jsonwebtoken.security.Jwks;
import java.security.Key;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Verifies an OpenID Connect id_token: signature against the provider's JWKS, then the claims. */
@Component
public class IdTokenVerifier {

    private static final Duration KEY_CACHE = Duration.ofHours(1);
    private static final long SKEW_SECONDS = 60;
    private static final String GOOGLE_ISSUER = "https://accounts.google.com";
    private static final Pattern UUID_FORM =
            Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");

    private record KeySet(List<Jwk<?>> keys, Instant fetchedAt) {
        Optional<Jwk<?>> find(String kid) {
            return keys.stream().filter(k -> kid.equals(k.getId())).findFirst();
        }
    }

    private final RestClient http;
    private final Clock clock;
    private final Map<String, KeySet> cache = new ConcurrentHashMap<>();

    public IdTokenVerifier(@Qualifier("oauthRestClient") RestClient http, Clock clock) {
        this.http = http;
        this.clock = clock;
    }

    public Claims verify(OAuthProviders.Config config, String idToken, String nonce) {
        AtomicReference<Jwk<?>> signingKey = new AtomicReference<>();
        Claims claims;
        try {
            claims = Jwts.parser()
                    .clock(() -> java.util.Date.from(clock.instant()))
                    .clockSkewSeconds(SKEW_SECONDS)
                    .keyLocator(header -> {
                        // Only RS256: an HMAC token would otherwise be "signed" with something an attacker knows.
                        if (!"RS256".equals(header.get("alg")) || !(header.get("kid") instanceof String kid)) {
                            throw new OAuthProviderException("Unacceptable id_token header");
                        }
                        Jwk<?> jwk = key(config.jwksUri(), kid);
                        signingKey.set(jwk);
                        return (Key) jwk.toKey();
                    })
                    .build()
                    .parseSignedClaims(idToken)
                    .getPayload();
        } catch (JwtException | IllegalArgumentException e) {
            // The library message may quote the token, so it is not chained.
            throw new OAuthProviderException("Invalid id_token (" + e.getClass().getSimpleName() + ")");
        }
        require(claims.getExpiration() != null, "id_token without expiry");
        checkAudience(config.clientId(), claims);
        require(nonce.equals(claims.get("nonce")), "id_token nonce mismatch");
        require(claims.getSubject() != null && !claims.getSubject().isBlank(), "id_token without subject");
        checkIssuer(config, claims, signingKey.get());
        return claims;
    }

    private static void checkAudience(String clientId, Claims claims) {
        Set<String> audience = claims.getAudience();
        require(audience != null && audience.contains(clientId), "id_token for another audience");
        Object authorisedParty = claims.get("azp");
        require(
                authorisedParty == null ? audience.size() == 1 : clientId.equals(authorisedParty),
                "id_token for another authorised party");
    }

    private static void checkIssuer(OAuthProviders.Config config, Claims claims, Jwk<?> jwk) {
        String issuer = claims.getIssuer();
        if (config.provider() == OAuthProvider.MICROSOFT) {
            // One endpoint serves every tenant: the issuer, and the issuer of the key that signed, must both
            // belong to the tenant named in the token.
            require(
                    claims.get("tid") instanceof String tid
                            && UUID_FORM.matcher(tid).matches(),
                    "id_token without a valid tenant");
            String tid = (String) claims.get("tid");
            require(config.issuer().replace("{tenantid}", tid).equals(issuer), "id_token from another issuer");
            require(
                    jwk.get("issuer") instanceof String keyIssuer
                            && keyIssuer.replace("{tenantid}", tid).equals(issuer),
                    "id_token key of another issuer");
            return;
        }
        // Google documents both spellings of its issuer.
        boolean googleShortForm = GOOGLE_ISSUER.equals(config.issuer()) && "accounts.google.com".equals(issuer);
        require(config.issuer().equals(issuer) || googleShortForm, "id_token from another issuer");
    }

    private Jwk<?> key(String jwksUri, String kid) {
        KeySet cached = cache.get(jwksUri);
        if (cached != null && cached.fetchedAt().plus(KEY_CACHE).isAfter(clock.instant())) {
            Optional<Jwk<?>> known = cached.find(kid);
            if (known.isPresent()) {
                return known.get();
            }
        }
        // Expired, or a key we have not seen: providers rotate, so look again once.
        KeySet fresh = fetch(jwksUri);
        cache.put(jwksUri, fresh);
        return fresh.find(kid).orElseThrow(() -> new OAuthProviderException("id_token signed by an unknown key"));
    }

    private KeySet fetch(String jwksUri) {
        try {
            String body = http.get().uri(jwksUri).retrieve().body(String.class);
            require(body != null, "Empty JWKS response");
            return new KeySet(List.copyOf(Jwks.setParser().build().parse(body).getKeys()), clock.instant());
        } catch (RestClientException | JwtException | IllegalArgumentException e) {
            throw new OAuthProviderException("Could not read the provider's keys", e);
        }
    }

    private static void require(boolean condition, String message) {
        if (!condition) {
            throw new OAuthProviderException(message);
        }
    }
}
