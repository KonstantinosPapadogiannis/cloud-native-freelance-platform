package dit.hua.gr.backend.api;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;

import java.nio.charset.StandardCharsets;
import java.util.Date;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class JwtFilterIT extends ApiTestBase {

    private static final MediaType PROBLEM = MediaType.valueOf("application/problem+json");
    private static final String PROTECTED = "/api/project/my-projects";

    @Value("${jwt.secret}") private String secret;

    @Test
    void garbageTokenReturns401NotThrows() throws Exception {
        mvc.perform(get(PROTECTED).header("Authorization", "Bearer abc"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(PROBLEM))
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void expiredTokenReturns401() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        String expired = Jwts.builder()
                .subject(u.getUsername())
                .claim("role", u.getRole())
                .issuedAt(new Date(System.currentTimeMillis() - 7_200_000))
                .expiration(new Date(System.currentTimeMillis() - 3_600_000))
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)))
                .compact();
        mvc.perform(get(PROTECTED).header("Authorization", bearer(expired)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void tokenOfDeletedUserReturns401() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        String token = tokenFor(u);
        users.delete(u);
        mvc.perform(get(PROTECTED).header("Authorization", bearer(token)))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(PROBLEM))
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void tokenOfRevokedUserReturns403() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        String token = tokenFor(u);
        u.setVerified(false);
        users.save(u);
        mvc.perform(get(PROTECTED).header("Authorization", bearer(token)))
                .andExpect(status().isForbidden())
                .andExpect(content().contentTypeCompatibleWith(PROBLEM))
                .andExpect(jsonPath("$.code").value("ACCOUNT_PENDING"));
    }

    @Test
    void validTokenStillWorks() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        mvc.perform(get(PROTECTED).header("Authorization", bearer(tokenFor(u))))
                .andExpect(status().isOk());
    }

    @Test
    void tokenWithStaleTvIs401() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        String token = tokenFor(u);
        mvc.perform(get(PROTECTED).header("Authorization", bearer(token))).andExpect(status().isOk());

        u.setTokenVersion(u.getTokenVersion() + 1);
        users.save(u);

        mvc.perform(get(PROTECTED).header("Authorization", bearer(token)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        mvc.perform(get(PROTECTED).header("Authorization", bearer(tokenFor(u)))).andExpect(status().isOk());
    }
}
