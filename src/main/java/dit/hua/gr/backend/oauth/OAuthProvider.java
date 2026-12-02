package dit.hua.gr.backend.oauth;

import dit.hua.gr.backend.model.SessionMethod;
import java.util.Arrays;
import java.util.Locale;
import java.util.Optional;

/** The providers ErgoHub can sign in with, and their public endpoints. */
public enum OAuthProvider {
    GOOGLE(
            "Google",
            SessionMethod.GOOGLE,
            "openid email profile",
            "https://accounts.google.com/o/oauth2/v2/auth",
            "https://oauth2.googleapis.com/token",
            "https://www.googleapis.com/oauth2/v3/certs",
            "https://accounts.google.com",
            ""),
    /** Plain OAuth 2.0: no id_token, the account is read from the API. */
    GITHUB(
            "GitHub",
            SessionMethod.GITHUB,
            "read:user user:email",
            "https://github.com/login/oauth/authorize",
            "https://github.com/login/oauth/access_token",
            "",
            "",
            "https://api.github.com"),
    /** The multi-tenant endpoint; the issuer carries the tenant of whoever signed in. */
    MICROSOFT(
            "Microsoft",
            SessionMethod.MICROSOFT,
            "openid email profile",
            "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
            "https://login.microsoftonline.com/common/oauth2/v2.0/token",
            "https://login.microsoftonline.com/common/discovery/v2.0/keys",
            "https://login.microsoftonline.com/{tenantid}/v2.0",
            "");

    private final String displayName;
    private final SessionMethod sessionMethod;
    private final String scope;
    final String authorizationUri;
    final String tokenUri;
    final String jwksUri;
    final String issuer;
    final String apiUri;

    OAuthProvider(
            String displayName,
            SessionMethod sessionMethod,
            String scope,
            String authorizationUri,
            String tokenUri,
            String jwksUri,
            String issuer,
            String apiUri) {
        this.displayName = displayName;
        this.sessionMethod = sessionMethod;
        this.scope = scope;
        this.authorizationUri = authorizationUri;
        this.tokenUri = tokenUri;
        this.jwksUri = jwksUri;
        this.issuer = issuer;
        this.apiUri = apiUri;
    }

    /** The name in URLs and property keys. */
    public String slug() {
        return name().toLowerCase(Locale.ROOT);
    }

    public String displayName() {
        return displayName;
    }

    public SessionMethod sessionMethod() {
        return sessionMethod;
    }

    public String scope() {
        return scope;
    }

    public static Optional<OAuthProvider> fromSlug(String slug) {
        return Arrays.stream(values()).filter(p -> p.slug().equals(slug)).findFirst();
    }

    public static OAuthProvider of(SessionMethod method) {
        return Arrays.stream(values())
                .filter(p -> p.sessionMethod == method)
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException(method + " is not a provider"));
    }
}
