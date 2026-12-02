package dit.hua.gr.backend.oauth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dit.hua.gr.backend.support.FakeOAuthProvider;
import dit.hua.gr.backend.support.MutableClock;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Date;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

class IdTokenVerifierTest {

    private static final String TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";

    private final MutableClock clock = new MutableClock();
    private FakeOAuthProvider fake;
    private IdTokenVerifier verifier;
    private OAuthProviders.Config google;
    private OAuthProviders.Config microsoft;

    @BeforeEach
    void start() {
        fake = new FakeOAuthProvider(clock);
        verifier = new IdTokenVerifier(RestClient.create(), clock);
        google = fake.config(OAuthProvider.GOOGLE);
        microsoft = fake.config(OAuthProvider.MICROSOFT);
    }

    @AfterEach
    void stop() {
        fake.close();
    }

    private void rejects(OAuthProviders.Config config, String token) {
        assertThatThrownBy(() -> verifier.verify(config, token, "nonce-1"))
                .isInstanceOf(OAuthProviderException.class)
                .hasMessageNotContaining(token);
    }

    @Test
    void acceptsAValidToken() {
        assertThat(verifier.verify(google, fake.idToken(b -> {}), "nonce-1").getSubject())
                .isEqualTo("subject-1");
    }

    @Test
    void rejectsAWrongIssuer() {
        rejects(google, fake.idToken(b -> b.issuer("https://evil.example")));
    }

    @Test
    void acceptsGooglesIssuerWithOrWithoutScheme() {
        OAuthProviders.Config real = new OAuthProviders.Config(
                OAuthProvider.GOOGLE,
                google.clientId(),
                google.clientSecret(),
                google.authorizationUri(),
                google.tokenUri(),
                google.jwksUri(),
                "https://accounts.google.com",
                "",
                google.scope());
        for (String issuer : new String[] {"https://accounts.google.com", "accounts.google.com"}) {
            assertThat(verifier.verify(real, fake.idToken(b -> b.issuer(issuer)), "nonce-1")
                            .getIssuer())
                    .isEqualTo(issuer);
        }
        rejects(google, fake.idToken(b -> b.issuer("accounts.google.com")));
    }

    @Test
    void rejectsAWrongAudience() {
        rejects(
                google,
                fake.idToken(b ->
                        b.claim("aud", null).audience().add("another-client").and()));
    }

    @Test
    void rejectsAForeignAuthorisedParty() {
        rejects(google, fake.idToken(b -> b.claim("azp", "another-client")));
        rejects(google, fake.idToken(b -> b.audience().add("another-client").and()));
    }

    @Test
    void rejectsAnExpiredToken() {
        String token = fake.idToken(b -> {});
        clock.advance(Duration.ofMinutes(7));
        rejects(google, token);
    }

    @Test
    void rejectsATokenWithoutExpiry() {
        rejects(google, fake.idToken(b -> b.expiration((Date) null)));
    }

    @Test
    void rejectsAWrongNonce() {
        rejects(google, fake.idToken(b -> b.claim("nonce", "other")));
        rejects(google, fake.idToken(b -> b.claim("nonce", null)));
    }

    @Test
    void rejectsATokenWithoutSubject() {
        rejects(google, fake.idToken(b -> b.subject(null)));
    }

    @Test
    void rejectsASignatureFromAnUnlistedKey() {
        var other = Jwts.SIG.RS256.keyPair().build();
        rejects(
                google,
                fake.claims(b -> {})
                        .signWith(other.getPrivate(), Jwts.SIG.RS256)
                        .compact());
        rejects(
                google,
                fake.claims(b -> b.header().keyId("unknown").and())
                        .signWith(other.getPrivate(), Jwts.SIG.RS256)
                        .compact());
    }

    @Test
    void rejectsAnHmacTokenSignedWithTheClientSecret() {
        var key = Keys.hmacShaKeyFor(FakeOAuthProvider.CLIENT_SECRET.getBytes(StandardCharsets.UTF_8));
        rejects(google, fake.claims(b -> {}).signWith(key, Jwts.SIG.HS256).compact());
    }

    @Test
    void rejectsAnUnsignedToken() {
        rejects(google, fake.claims(b -> {}).compact());
    }

    @Test
    void picksUpARotatedKeyAndOtherwiseCachesTheSet() {
        verifier.verify(google, fake.idToken(b -> {}), "nonce-1");
        verifier.verify(google, fake.idToken(b -> {}), "nonce-1");
        assertThat(fake.jwksRequests()).isEqualTo(1);

        fake.rotateKey();
        verifier.verify(google, fake.idToken(b -> {}), "nonce-1");
        assertThat(fake.jwksRequests()).isEqualTo(2);
    }

    private String tenantToken(String tid, String issuerTenant) {
        return fake.idToken(
                b -> b.issuer(fake.baseUrl() + "/" + issuerTenant + "/v2.0").claim("tid", tid));
    }

    @Test
    void microsoftAcceptsATenantTokenWithATemplateKeyIssuer() {
        fake.keyIssuer(microsoft.issuer());
        assertThat(verifier.verify(microsoft, tenantToken(TENANT, TENANT), "nonce-1")
                        .getSubject())
                .isEqualTo("subject-1");
    }

    @Test
    void microsoftAcceptsATenantSpecificKeyIssuer() {
        fake.keyIssuer(fake.baseUrl() + "/" + TENANT + "/v2.0");
        assertThat(verifier.verify(microsoft, tenantToken(TENANT, TENANT), "nonce-1")
                        .getSubject())
                .isEqualTo("subject-1");
    }

    @Test
    void microsoftRejectsAnIssuerOfAnotherTenant() {
        fake.keyIssuer(microsoft.issuer());
        rejects(microsoft, tenantToken(TENANT, UUID.randomUUID().toString()));
    }

    @Test
    void microsoftRejectsATenantThatIsNotAUuid() {
        fake.keyIssuer(microsoft.issuer());
        rejects(microsoft, tenantToken("common", "common"));
        rejects(microsoft, fake.idToken(b -> b.issuer(fake.baseUrl() + "/" + TENANT + "/v2.0")));
    }

    @Test
    void microsoftRejectsAKeyOfAnotherTenant() {
        fake.keyIssuer(fake.baseUrl() + "/" + UUID.randomUUID() + "/v2.0");
        rejects(microsoft, tenantToken(TENANT, TENANT));
    }

    @Test
    void microsoftRejectsAKeyWithoutAnIssuer() {
        rejects(microsoft, tenantToken(TENANT, TENANT));
    }
}
