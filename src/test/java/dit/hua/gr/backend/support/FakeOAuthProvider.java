package dit.hua.gr.backend.support;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import dit.hua.gr.backend.oauth.OAuthProvider;
import dit.hua.gr.backend.oauth.OAuthProviders;
import io.jsonwebtoken.JwtBuilder;
import io.jsonwebtoken.Jwts;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigInteger;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.interfaces.RSAPublicKey;
import java.time.Clock;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Consumer;
import org.springframework.web.util.UriComponentsBuilder;

/** A local stand-in for a provider: token, JWKS and GitHub-like API endpoints, with keys generated per run. */
public class FakeOAuthProvider implements AutoCloseable {

    public static final String CLIENT_ID = "test-client";
    public static final String CLIENT_SECRET = "test-client-secret-used-only-by-the-fake-provider";

    /** The person who consents: what the id_token or the API will say about them. */
    public record Account(
            Map<String, Object> idTokenClaims,
            Map<String, Object> user,
            List<Map<String, Object>> emails,
            boolean tokenError) {}

    private record Grant(Account account, String challenge, String nonce, String redirectUri) {}

    private final ObjectMapper json = new ObjectMapper();
    private final Map<String, Grant> codes = new ConcurrentHashMap<>();
    private final Map<String, Account> accessTokens = new ConcurrentHashMap<>();
    private final HttpServer server;
    private volatile Clock clock;

    private volatile KeyPair keys = Jwts.SIG.RS256.keyPair().build();
    private volatile String kid = UUID.randomUUID().toString();
    private volatile String keyIssuer;
    private volatile int jwksRequests;

    public FakeOAuthProvider(Clock clock) {
        this.clock = clock;
        try {
            server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        server.createContext("/token", this::token);
        server.createContext("/jwks", this::jwks);
        server.createContext("/user", this::api);
        server.start();
    }

    /** Lets a shared instance follow the clock of the application under test. */
    public void useClock(Clock clock) {
        this.clock = clock;
    }

    public String baseUrl() {
        return "http://" + server.getAddress().getHostString() + ":"
                + server.getAddress().getPort();
    }

    public OAuthProviders.Config config(OAuthProvider provider) {
        String issuer = provider == OAuthProvider.MICROSOFT ? baseUrl() + "/{tenantid}/v2.0" : baseUrl();
        return new OAuthProviders.Config(
                provider,
                CLIENT_ID,
                CLIENT_SECRET,
                baseUrl() + "/authorize",
                baseUrl() + "/token",
                baseUrl() + "/jwks",
                issuer,
                baseUrl(),
                provider.scope());
    }

    public String kid() {
        return kid;
    }

    public int jwksRequests() {
        return jwksRequests;
    }

    /** Replaces the signing key, as providers do from time to time. */
    public void rotateKey() {
        keys = Jwts.SIG.RS256.keyPair().build();
        kid = UUID.randomUUID().toString();
    }

    /** The "issuer" member Microsoft publishes next to each key; null leaves it out. */
    public void keyIssuer(String issuer) {
        keyIssuer = issuer;
    }

    /** A valid, still unsigned id token that the caller may bend. */
    public JwtBuilder claims(Consumer<JwtBuilder> changes) {
        JwtBuilder builder = Jwts.builder()
                .header()
                .keyId(kid)
                .and()
                .issuer(baseUrl())
                .audience()
                .add(CLIENT_ID)
                .and()
                .subject("subject-1")
                .issuedAt(Date.from(clock.instant()))
                .expiration(Date.from(clock.instant().plusSeconds(300)))
                .claim("nonce", "nonce-1");
        changes.accept(builder);
        return builder;
    }

    public String idToken(Consumer<JwtBuilder> changes) {
        return claims(changes).signWith(keys.getPrivate(), Jwts.SIG.RS256).compact();
    }

    /** Plays the consent screen: returns a code bound to the request's challenge, nonce and redirect URI. */
    public String authorize(String authorizationUrl, Account account) {
        Map<String, String> query = new HashMap<>();
        UriComponentsBuilder.fromUriString(authorizationUrl)
                .build()
                .getQueryParams()
                .forEach((name, values) -> query.put(name, decode(values.get(0))));
        String code = UUID.randomUUID().toString();
        codes.put(code, new Grant(account, query.get("code_challenge"), query.get("nonce"), query.get("redirect_uri")));
        return code;
    }

    @Override
    public void close() {
        server.stop(0);
    }

    private void token(HttpExchange exchange) throws IOException {
        Map<String, String> form = form(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
        Grant grant = form.containsKey("code") ? codes.remove(form.get("code")) : null;
        if (grant != null && grant.account().tokenError()) {
            // GitHub reports a failed exchange with status 200.
            respond(exchange, 200, Map.of("error", "bad_verification_code"));
            return;
        }
        boolean valid = grant != null
                && "authorization_code".equals(form.get("grant_type"))
                && CLIENT_ID.equals(form.get("client_id"))
                && CLIENT_SECRET.equals(form.get("client_secret"))
                && Objects.equals(grant.redirectUri(), form.get("redirect_uri"))
                && form.containsKey("code_verifier")
                && Objects.equals(grant.challenge(), s256(form.get("code_verifier")));
        if (!valid) {
            respond(exchange, 400, Map.of("error", "invalid_grant"));
            return;
        }
        String accessToken = UUID.randomUUID().toString();
        accessTokens.put(accessToken, grant.account());
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("access_token", accessToken);
        body.put("token_type", "bearer");
        if (grant.account().idTokenClaims() != null) {
            body.put("id_token", idToken(builder -> {
                builder.claim("nonce", grant.nonce());
                grant.account().idTokenClaims().forEach(builder::claim);
            }));
        }
        respond(exchange, 200, body);
    }

    private void jwks(HttpExchange exchange) throws IOException {
        jwksRequests++;
        RSAPublicKey key = (RSAPublicKey) keys.getPublic();
        Map<String, Object> jwk = new LinkedHashMap<>();
        jwk.put("kty", "RSA");
        jwk.put("use", "sig");
        jwk.put("alg", "RS256");
        jwk.put("kid", kid);
        jwk.put("n", base64(key.getModulus()));
        jwk.put("e", base64(key.getPublicExponent()));
        if (keyIssuer != null) {
            jwk.put("issuer", keyIssuer);
        }
        respond(exchange, 200, Map.of("keys", List.of(jwk)));
    }

    private void api(HttpExchange exchange) throws IOException {
        String header = exchange.getRequestHeaders().getFirst("Authorization");
        Account account = header != null && header.startsWith("Bearer ") ? accessTokens.get(header.substring(7)) : null;
        if (account == null) {
            respond(exchange, 401, Map.of("message", "Bad credentials"));
        } else if (exchange.getRequestURI().getPath().equals("/user/emails")) {
            respond(exchange, 200, account.emails());
        } else {
            respond(exchange, 200, account.user());
        }
    }

    private void respond(HttpExchange exchange, int status, Object body) throws IOException {
        byte[] bytes = json.writeValueAsBytes(body);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    private static Map<String, String> form(String body) {
        Map<String, String> values = new HashMap<>();
        for (String pair : body.split("&")) {
            String[] parts = pair.split("=", 2);
            if (parts.length == 2) {
                values.put(decode(parts[0]), decode(parts[1]));
            }
        }
        return values;
    }

    private static String decode(String value) {
        return URLDecoder.decode(value, StandardCharsets.UTF_8);
    }

    private static String base64(BigInteger value) {
        byte[] bytes = value.toByteArray();
        if (bytes[0] == 0) {
            bytes = Arrays.copyOfRange(bytes, 1, bytes.length);
        }
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String s256(String verifier) {
        try {
            return Base64.getUrlEncoder()
                    .withoutPadding()
                    .encodeToString(
                            MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
