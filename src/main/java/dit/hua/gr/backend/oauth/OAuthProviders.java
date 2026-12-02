package dit.hua.gr.backend.oauth;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** The providers that have both a client id and a secret; the others do not exist as far as the application goes. */
@Component
public class OAuthProviders {

    public record Config(
            OAuthProvider provider,
            String clientId,
            String clientSecret,
            String authorizationUri,
            String tokenUri,
            String jwksUri,
            String issuer,
            String apiUri,
            String scope) {
        @Override
        public String toString() {
            // The secret must not reach a log through an accidental print.
            return "Config[" + provider + "]";
        }
    }

    private final List<Config> configured;

    public OAuthProviders(Environment environment) {
        this.configured = Arrays.stream(OAuthProvider.values())
                .map(provider -> read(environment, provider))
                .flatMap(Optional::stream)
                .toList();
    }

    public List<Config> configured() {
        return configured;
    }

    public Config require(String slug) {
        return configured.stream()
                .filter(c -> c.provider().slug().equals(slug))
                .findFirst()
                .orElseThrow(
                        () -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown sign-in provider"));
    }

    private static Optional<Config> read(Environment environment, OAuthProvider provider) {
        String prefix = "app.oauth." + provider.slug() + ".";
        String clientId = environment.getProperty(prefix + "client-id", "").strip();
        String clientSecret =
                environment.getProperty(prefix + "client-secret", "").strip();
        if (clientId.isEmpty() || clientSecret.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(new Config(
                provider,
                clientId,
                clientSecret,
                environment.getProperty(prefix + "authorization-uri", provider.authorizationUri),
                environment.getProperty(prefix + "token-uri", provider.tokenUri),
                environment.getProperty(prefix + "jwks-uri", provider.jwksUri),
                environment.getProperty(prefix + "issuer", provider.issuer),
                environment.getProperty(prefix + "api-uri", provider.apiUri),
                provider.scope()));
    }
}
