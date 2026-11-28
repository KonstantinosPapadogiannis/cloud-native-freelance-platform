package dit.hua.gr.backend.service;

import dit.hua.gr.backend.model.AuthSession;
import dit.hua.gr.backend.model.User;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

@Service
public class JwtService {

    private static final int MIN_SECRET_BYTES = 32;

    private final SecretKey signingKey;

    public JwtService(@Value("${jwt.secret}") String secret) {
        if (secret == null || secret.isBlank()) {
            throw new IllegalStateException(
                    "jwt.secret is empty: set the JWT_SECRET environment variable to a random string of at least "
                            + MIN_SECRET_BYTES + " bytes");
        }
        byte[] keyBytes = secret.getBytes(StandardCharsets.UTF_8);
        if (keyBytes.length < MIN_SECRET_BYTES) {
            throw new IllegalStateException(
                    "jwt.secret is too short (" + keyBytes.length + " bytes): JWT_SECRET must be at least "
                            + MIN_SECRET_BYTES + " bytes");
        }
        this.signingKey = Keys.hmacShaKeyFor(keyBytes);
    }

    public String extractUsername(String token){
        return extractClaim(token, Claims::getSubject);
    }

    public String extractRole(String token) {
        return extractClaim(token, claims -> claims.get("role", String.class));
    }

    public boolean extractIsVerified(String token) {
        return extractClaim(token, claims -> claims.get("isVerified", Boolean.class));
    }



    /** The version of the account's sessions the token was issued under; tokens from before it existed read as 0. */
    public int extractTokenVersion(String token) {
        Integer version = extractClaim(token, claims -> claims.get("tv", Integer.class));
        return version == null ? 0 : version;
    }

    public boolean isValid(String token, UserDetails user){
        String username = extractUsername(token);
        if (user instanceof User account && extractTokenVersion(token) != account.getTokenVersion()) {
            // A password reset ended this session.
            return false;
        }
        return (username.equals(user.getUsername())) && !isTokenExpired(token);
    }

    private boolean isTokenExpired(String token) {
        String username = extractUsername(token);
        return extractExpiration(token).before(new Date());
    }

    private Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }

    public <T> T extractClaim(String token, Function<Claims, T> resolver){
        Claims claims = extractAllClaims(token);
        return resolver.apply(claims);
    }


    private Claims extractAllClaims(String token){
        return Jwts
                .parser()
                .verifyWith(getSigninKey())
                .build()
                .parseSignedClaims(token)
                .getPayload();

    }

    /** A token for one sign-in session: it lives as long as the session's maximum lifetime and names it in sid. */
    public String generateToken(User user, AuthSession session) {
        return Jwts
                .builder()
                .subject(user.getUsername())
                .claim("role", user.getRole())
                .claim("isVerified", user.isVerified())
                .claim("tv", user.getTokenVersion())
                .claim("sid", session.getId().toString())
                .issuedAt(Date.from(session.getCreatedAt()))
                .expiration(Date.from(session.getExpiresAt()))
                .signWith(getSigninKey())
                .compact();
    }

    /** The session the token belongs to; empty for tokens issued before sessions existed or with a malformed id. */
    public Optional<UUID> extractSessionId(String token) {
        String sid = extractClaim(token, claims -> claims.get("sid", String.class));
        if (sid == null) {
            return Optional.empty();
        }
        try {
            return Optional.of(UUID.fromString(sid));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }

    private SecretKey getSigninKey() {
        return signingKey;
    }

}
