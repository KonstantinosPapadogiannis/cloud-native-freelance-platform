package dit.hua.gr.backend.service;

import dit.hua.gr.backend.model.AuthSession;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import io.jsonwebtoken.Claims;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.userdetails.UserDetails;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class JwtServiceTest {

    private static final String TEST_SECRET = "unit-test-only-secret-not-for-real-use-0123456789";

    private JwtService jwtService;
    private User testUser;
    private String token;
    private AuthSession session;

    @BeforeEach
    void setUp() {
        jwtService = new JwtService(TEST_SECRET);
        
        // Create a test user
        testUser = new User();
        testUser.setUsername("testuser");
        testUser.setEmail("test@example.com");
        testUser.setPassword("password");
        testUser.setRole(Role.CLIENT);
        testUser.setVerified(true);
        
        // Generate a token for the test user
        Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        session = new AuthSession(UUID.randomUUID(), 1, SessionMethod.PASSWORD, now, now.plus(Duration.ofHours(24)));
        token = jwtService.generateToken(testUser, session);
    }

    @Test
    void extractUsername_ShouldReturnCorrectUsername() {
        // Act
        String username = jwtService.extractUsername(token);
        
        // Assert
        assertEquals("testuser", username);
    }

    @Test
    void extractRole_ShouldReturnCorrectRole() {
        // Act
        String role = jwtService.extractRole(token);
        
        // Assert
        assertEquals("CLIENT", role);
    }

    @Test
    void extractIsVerified_ShouldReturnCorrectVerificationStatus() {
        // Act
        boolean isVerified = jwtService.extractIsVerified(token);
        
        // Assert
        assertTrue(isVerified);
    }

    @Test
    void isValid_WithValidToken_ShouldReturnTrue() {
        // Arrange
        UserDetails userDetails = mock(UserDetails.class);
        when(userDetails.getUsername()).thenReturn("testuser");
        
        // Act
        boolean isValid = jwtService.isValid(token, userDetails);
        
        // Assert
        assertTrue(isValid);
    }

    @Test
    void isValid_WithInvalidUsername_ShouldReturnFalse() {
        // Arrange
        UserDetails userDetails = mock(UserDetails.class);
        when(userDetails.getUsername()).thenReturn("wronguser");
        
        // Act
        boolean isValid = jwtService.isValid(token, userDetails);
        
        // Assert
        assertFalse(isValid);
    }

    @Test
    void generateToken_ShouldCreateValidToken() {
        // Act
        String newToken = jwtService.generateToken(testUser, session);
        
        // Assert
        assertNotNull(newToken);
        assertTrue(newToken.length() > 0);
        
        // Verify token contains correct claims
        assertEquals("testuser", jwtService.extractUsername(newToken));
        assertEquals("CLIENT", jwtService.extractRole(newToken));
        assertTrue(jwtService.extractIsVerified(newToken));
    }

    @Test
    void extractClaim_ShouldExtractSpecificClaim() {
        // Act
        Date issuedAt = jwtService.extractClaim(token, Claims::getIssuedAt);
        
        // Assert
        assertNotNull(issuedAt);
        assertTrue(issuedAt.before(new Date()) || issuedAt.equals(new Date()));
    }

    @Test
    void constructor_WithMissingSecret_ShouldFailWithClearMessage() {
        IllegalStateException ex = assertThrows(IllegalStateException.class, () -> new JwtService(null));
        assertTrue(ex.getMessage().contains("JWT_SECRET"));
        assertThrows(IllegalStateException.class, () -> new JwtService(""));
        assertThrows(IllegalStateException.class, () -> new JwtService("   "));
    }

    @Test
    void constructor_WithShortSecret_ShouldFailWithClearMessage() {
        IllegalStateException ex = assertThrows(IllegalStateException.class, () -> new JwtService("too-short"));
        assertTrue(ex.getMessage().contains("32"));
        assertTrue(ex.getMessage().contains("JWT_SECRET"));
    }

    @Test
    void tokenCarriesTheUsersTokenVersion() {
        testUser.setTokenVersion(3);

        assertEquals(3, jwtService.extractTokenVersion(jwtService.generateToken(testUser, session)));
    }

    @Test
    void tokenWithoutTvClaimReadsAsZero() {
        String legacy = io.jsonwebtoken.Jwts.builder()
                .subject("testuser")
                .claim("role", Role.CLIENT)
                .expiration(new Date(System.currentTimeMillis() + 60_000))
                .signWith(io.jsonwebtoken.security.Keys.hmacShaKeyFor(
                        TEST_SECRET.getBytes(java.nio.charset.StandardCharsets.UTF_8)))
                .compact();

        assertEquals(0, jwtService.extractTokenVersion(legacy));
    }

    @Test
    void tokenCarriesSidAndTheSessionLifetime() {
        assertEquals(session.getId(), jwtService.extractSessionId(token).orElseThrow());
        assertEquals(Date.from(session.getCreatedAt()), jwtService.extractClaim(token, Claims::getIssuedAt));
        assertEquals(Date.from(session.getExpiresAt()), jwtService.extractClaim(token, Claims::getExpiration));
    }

    @Test
    void tokenWithoutOrWithMalformedSidHasNoSession() {
        javax.crypto.SecretKey key = io.jsonwebtoken.security.Keys.hmacShaKeyFor(
                TEST_SECRET.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        String noSid = io.jsonwebtoken.Jwts.builder().subject("testuser")
                .expiration(new Date(System.currentTimeMillis() + 60_000)).signWith(key).compact();
        String badSid = io.jsonwebtoken.Jwts.builder().subject("testuser").claim("sid", "x")
                .expiration(new Date(System.currentTimeMillis() + 60_000)).signWith(key).compact();

        assertTrue(jwtService.extractSessionId(noSid).isEmpty());
        assertTrue(jwtService.extractSessionId(badSid).isEmpty());
    }
}
