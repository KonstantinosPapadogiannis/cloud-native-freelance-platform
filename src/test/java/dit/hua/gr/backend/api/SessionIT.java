package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Date;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.ResultActions;

/** A token stops working after 30 minutes without reported user activity; background polling does not count. */
class SessionIT extends ApiTestBase {

    private static final String PROTECTED = "/api/project/my-projects";
    private static final String POLLED = "/api/notifications/unread-count";

    @Value("${jwt.secret}")
    private String secret;

    @Autowired
    private PasswordEncoder encoder;

    @BeforeEach
    void freezeClock() {
        clock.freeze();
    }

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    private ResultActions getWith(String path, String token) throws Exception {
        return mvc.perform(get(path).header("Authorization", bearer(token)));
    }

    private ResultActions postWith(String path, String token) throws Exception {
        return mvc.perform(post(path).header("Authorization", bearer(token)));
    }

    private String clientToken() {
        return tokenFor(createUser("client", Role.CLIENT, true));
    }

    @Test
    void anyoneCanReadTheIdleLimit() throws Exception {
        mvc.perform(get("/api/public/auth/session-policy"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.idleTimeoutMinutes").value(30));
    }

    @Test
    void pollingDoesNotKeepAnIdleSessionAlive() throws Exception {
        String token = clientToken();

        for (int step : new int[] {10, 10, 9}) {
            clock.advance(Duration.ofMinutes(step));
            getWith(POLLED, token).andExpect(status().isOk());
            getWith(PROTECTED, token).andExpect(status().isOk());
        }
        clock.advance(Duration.ofMinutes(1).plusSeconds(1));
        getWith(POLLED, token)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("SESSION_IDLE"));
        getWith(PROTECTED, token)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("SESSION_IDLE"));
    }

    @Test
    void activityKeepsTheSessionAlive() throws Exception {
        String token = clientToken();

        clock.advance(Duration.ofMinutes(20));
        postWith("/api/session/activity", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.idleTimeoutSeconds").value(1800))
                .andExpect(jsonPath("$.expiresInSeconds").value(1800));
        clock.advance(Duration.ofMinutes(29));
        getWith(PROTECTED, token).andExpect(status().isOk());
        clock.advance(Duration.ofMinutes(1).plusSeconds(1));
        getWith(PROTECTED, token)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("SESSION_IDLE"));
    }

    @Test
    void statusReportsTimeLeftWithoutExtending() throws Exception {
        String token = clientToken();

        clock.advance(Duration.ofMinutes(10));
        getWith("/api/session", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.idleTimeoutSeconds").value(1800))
                .andExpect(jsonPath("$.expiresInSeconds").value(1200));
        clock.advance(Duration.ofMinutes(20).plusSeconds(1));
        getWith("/api/session", token)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("SESSION_IDLE"));
    }

    @Test
    void activityAfterIdleIsRejected() throws Exception {
        String token = clientToken();

        clock.advance(Duration.ofMinutes(31));
        postWith("/api/session/activity", token)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("SESSION_IDLE"));
        getWith(PROTECTED, token)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("SESSION_IDLE"));
    }

    @Test
    void logoutRevokesOnlyThisSession() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        String first = tokenFor(u);
        String second = tokenFor(u);

        postWith("/api/logout", first).andExpect(status().isNoContent());

        getWith(PROTECTED, first)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        getWith(PROTECTED, second).andExpect(status().isOk());
    }

    @Test
    void tokenWithoutSidIs401() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        String legacy = Jwts.builder()
                .subject(u.getUsername())
                .claim("role", u.getRole())
                .claim("isVerified", true)
                .claim("tv", u.getTokenVersion())
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + 3_600_000))
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)))
                .compact();

        getWith(PROTECTED, legacy)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void sidOfAnotherUserIs401() throws Exception {
        User a = createUser("client", Role.CLIENT, true);
        User b = createUser("client", Role.CLIENT, true);
        String sidOfA = jwtService.extractSessionId(tokenFor(a)).orElseThrow().toString();
        String forged = Jwts.builder()
                .subject(b.getUsername())
                .claim("role", b.getRole())
                .claim("isVerified", true)
                .claim("tv", b.getTokenVersion())
                .claim("sid", sidOfA)
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + 3_600_000))
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)))
                .compact();

        getWith(PROTECTED, forged)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void endedSessionHidesThePendingState() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        String token = tokenFor(u);
        postWith("/api/logout", token).andExpect(status().isNoContent());
        u.setVerified(false);
        users.save(u);

        getWith(PROTECTED, token)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void deadTokenStillReachesPublicEndpoints() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        u.setPassword(encoder.encode("correct-horse"));
        users.save(u);
        String token = tokenFor(u);
        clock.advance(Duration.ofMinutes(31));

        getWith("/api/public/stats", token).andExpect(status().isOk());
        String body = "{\"username\":\"" + u.getUsername() + "\",\"password\":\"correct-horse\"}";
        String fresh = mvc.perform(post("/api/login")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String newToken = json.readTree(fresh).get("token").asText();

        assertThat(newToken).isNotEqualTo(token);
        getWith(PROTECTED, newToken).andExpect(status().isOk());
    }
}
