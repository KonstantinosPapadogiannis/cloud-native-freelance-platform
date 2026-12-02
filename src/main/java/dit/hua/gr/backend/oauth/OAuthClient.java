package dit.hua.gr.backend.oauth;

import com.fasterxml.jackson.databind.JsonNode;
import io.jsonwebtoken.Claims;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Exchanges an authorisation code (with its PKCE verifier) and reads who signed in. */
@Component
public class OAuthClient {

    private static final int EMAIL_LENGTH = 255;

    private final RestClient http;
    private final IdTokenVerifier idTokens;

    public OAuthClient(@Qualifier("oauthRestClient") RestClient http, IdTokenVerifier idTokens) {
        this.http = http;
        this.idTokens = idTokens;
    }

    public ProviderIdentity identify(
            OAuthProviders.Config config, String code, String codeVerifier, String redirectUri, String nonce) {
        JsonNode tokens = exchange(config, code, codeVerifier, redirectUri);
        if (config.provider() == OAuthProvider.GITHUB) {
            return github(config, text(tokens, "access_token"));
        }
        Claims claims = idTokens.verify(config, text(tokens, "id_token"), nonce);
        if (config.provider() == OAuthProvider.GOOGLE) {
            Object verified = claims.get("email_verified");
            return identity(
                    config.provider(),
                    claims.getSubject(),
                    claims.get("email"),
                    Boolean.TRUE.equals(verified) || "true".equals(verified));
        }
        // A Microsoft account is a tenant plus an object in it. Its email claim is editable by the tenant's
        // administrator, so it is never treated as verified.
        if (!(claims.get("oid") instanceof String objectId) || objectId.isBlank()) {
            throw new OAuthProviderException("id_token without an object identifier");
        }
        return identity(config.provider(), claims.get("tid") + ":" + objectId, claims.get("email"), false);
    }

    private JsonNode exchange(OAuthProviders.Config config, String code, String codeVerifier, String redirectUri) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "authorization_code");
        form.add("code", code);
        form.add("redirect_uri", redirectUri);
        form.add("client_id", config.clientId());
        form.add("client_secret", config.clientSecret());
        form.add("code_verifier", codeVerifier);
        try {
            return required(http.post()
                    .uri(config.tokenUri())
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(form)
                    .retrieve()
                    .body(JsonNode.class));
        } catch (RestClientException e) {
            // The cause can quote the response body, so only its type is kept.
            throw new OAuthProviderException(
                    "Code exchange failed (" + e.getClass().getSimpleName() + ")");
        }
    }

    private ProviderIdentity github(OAuthProviders.Config config, String accessToken) {
        JsonNode user = api(config.apiUri() + "/user", accessToken);
        if (!user.path("id").canConvertToLong()) {
            throw new OAuthProviderException("Account without an identifier");
        }
        // The profile's public email is whatever the user typed; only the verified primary address counts.
        for (JsonNode entry : api(config.apiUri() + "/user/emails", accessToken)) {
            if (entry.path("primary").asBoolean() && entry.path("verified").asBoolean()) {
                return identity(
                        config.provider(),
                        user.path("id").asText(),
                        entry.path("email").asText(null),
                        true);
            }
        }
        return identity(config.provider(), user.path("id").asText(), null, false);
    }

    private JsonNode api(String uri, String accessToken) {
        try {
            return required(http.get()
                    .uri(uri)
                    .headers(headers -> headers.setBearerAuth(accessToken))
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(JsonNode.class));
        } catch (RestClientException e) {
            throw new OAuthProviderException(
                    "Could not read the account (" + e.getClass().getSimpleName() + ")");
        }
    }

    private static JsonNode required(JsonNode body) {
        if (body == null) {
            throw new OAuthProviderException("Empty response from the provider");
        }
        return body;
    }

    private static String text(JsonNode node, String field) {
        String value = node.path(field).asText("");
        if (value.isEmpty()) {
            throw new OAuthProviderException("Provider response without " + field);
        }
        return value;
    }

    private static ProviderIdentity identity(OAuthProvider provider, String subject, Object email, boolean verified) {
        if (subject.length() > EMAIL_LENGTH) {
            throw new OAuthProviderException("Subject too long");
        }
        String address = email instanceof String s ? s.strip() : "";
        boolean usable = !address.isEmpty() && address.length() <= EMAIL_LENGTH && address.contains("@");
        return new ProviderIdentity(provider, subject, usable ? address : null, usable && verified);
    }
}
