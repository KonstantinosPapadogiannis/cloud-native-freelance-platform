package dit.hua.gr.backend.oauth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dit.hua.gr.backend.support.FakeOAuthProvider;
import dit.hua.gr.backend.support.FakeOAuthProvider.Account;
import dit.hua.gr.backend.support.MutableClock;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

class OAuthClientTest {

    private static final String TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";
    private static final String REDIRECT = "http://localhost:3000/api/oauth/x/callback";
    private static final String VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    // RFC 7636, appendix B: the S256 challenge of VERIFIER.
    private static final String CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

    private final MutableClock clock = new MutableClock();
    private FakeOAuthProvider fake;
    private OAuthClient client;

    @BeforeEach
    void start() {
        fake = new FakeOAuthProvider(clock);
        RestClient http = RestClient.create();
        client = new OAuthClient(http, new IdTokenVerifier(http, clock));
    }

    @AfterEach
    void stop() {
        fake.close();
    }

    private ProviderIdentity identify(OAuthProvider provider, Account account, String verifier) {
        OAuthProviders.Config config = fake.config(provider);
        fake.keyIssuer(provider == OAuthProvider.MICROSOFT ? config.issuer() : null);
        String code = fake.authorize(
                config.authorizationUri() + "?code_challenge=" + CHALLENGE + "&nonce=n-1&redirect_uri=" + REDIRECT,
                account);
        return client.identify(config, code, verifier, REDIRECT, "n-1");
    }

    private ProviderIdentity identify(OAuthProvider provider, Account account) {
        return identify(provider, account, VERIFIER);
    }

    private static Account oidc(Map<String, Object> claims) {
        return new Account(claims, null, null, false);
    }

    private static Account github(List<Map<String, Object>> emails) {
        return new Account(null, Map.of("id", 4242, "login", "octo", "email", "public@example.test"), emails, false);
    }

    private static Map<String, Object> mail(String address, boolean primary, boolean verified) {
        return Map.of("email", address, "primary", primary, "verified", verified);
    }

    private Map<String, Object> microsoftClaims() {
        return new HashMap<>(Map.of(
                "iss",
                fake.baseUrl() + "/" + TENANT + "/v2.0",
                "tid",
                TENANT,
                "oid",
                "object-1",
                "email",
                "anna@contoso.test",
                "email_verified",
                true));
    }

    @Test
    void googleIdentityWithVerifiedEmail() {
        for (Object flag : new Object[] {true, "true"}) {
            assertThat(identify(
                            OAuthProvider.GOOGLE,
                            oidc(Map.of("sub", "g-1", "email", " anna@example.test ", "email_verified", flag))))
                    .isEqualTo(new ProviderIdentity(OAuthProvider.GOOGLE, "g-1", "anna@example.test", true));
        }
    }

    @Test
    void googleUnverifiedEmailStaysUnverified() {
        ProviderIdentity identity =
                identify(OAuthProvider.GOOGLE, oidc(Map.of("email", "anna@example.test", "email_verified", false)));
        assertThat(identity.email()).isEqualTo("anna@example.test");
        assertThat(identity.emailVerified()).isFalse();
    }

    @Test
    void microsoftSubjectIsTenantAndObjectAndEmailIsNeverVerified() {
        assertThat(identify(OAuthProvider.MICROSOFT, oidc(microsoftClaims())))
                .isEqualTo(new ProviderIdentity(
                        OAuthProvider.MICROSOFT, TENANT + ":object-1", "anna@contoso.test", false));
    }

    @Test
    void microsoftWithoutOidFails() {
        Map<String, Object> claims = microsoftClaims();
        claims.remove("oid");
        assertThatThrownBy(() -> identify(OAuthProvider.MICROSOFT, oidc(claims)))
                .isInstanceOf(OAuthProviderException.class);
    }

    @Test
    void githubUsesThePrimaryVerifiedEmail() {
        assertThat(identify(
                        OAuthProvider.GITHUB,
                        github(List.of(mail("old@example.test", false, true), mail("octo@example.test", true, true)))))
                .isEqualTo(new ProviderIdentity(OAuthProvider.GITHUB, "4242", "octo@example.test", true));
    }

    @Test
    void githubWithoutVerifiedPrimaryHasNoEmail() {
        ProviderIdentity identity = identify(
                OAuthProvider.GITHUB,
                github(List.of(mail("old@example.test", false, true), mail("octo@example.test", true, false))));
        assertThat(identity.email()).isNull();
        assertThat(identity.emailVerified()).isFalse();
    }

    @Test
    void missingEmailIsNull() {
        for (Map<String, Object> claims : List.<Map<String, Object>>of(
                Map.of("email_verified", true),
                Map.of("email", "not-an-address", "email_verified", true),
                Map.of("email", "a".repeat(250) + "@x.test", "email_verified", true))) {
            ProviderIdentity identity = identify(OAuthProvider.GOOGLE, oidc(claims));
            assertThat(identity.email()).isNull();
            assertThat(identity.emailVerified()).isFalse();
        }
    }

    @Test
    void githubErrorBodyWith200Fails() {
        Account refused = new Account(null, Map.of("id", 1), List.of(), true);
        assertThatThrownBy(() -> identify(OAuthProvider.GITHUB, refused)).isInstanceOf(OAuthProviderException.class);
    }

    @Test
    void wrongVerifierFails() {
        assertThatThrownBy(() -> identify(OAuthProvider.GITHUB, github(List.of()), "another-verifier"))
                .isInstanceOf(OAuthProviderException.class);
    }
}
