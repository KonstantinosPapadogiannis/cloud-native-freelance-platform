package dit.hua.gr.backend.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

@TestPropertySource(properties = "app.login.max-failures-per-ten-minutes=2")
class LoginLimitIT extends ApiTestBase {

    @AfterEach
    void realTime() {
        clock.reset();
    }

    @Autowired
    private PasswordEncoder encoder;

    private User account(String name, boolean verified) {
        User user = createUser(name, Role.CLIENT, verified);
        user.setPassword(encoder.encode("test-password"));
        return users.save(user);
    }

    private ResultActions login(String username, String password, String ip) throws Exception {
        String body = json.writeValueAsString(Map.of("username", username, "password", password));
        return mvc.perform(post("/api/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .with(request -> {
                    request.setRemoteAddr(ip);
                    return request;
                }));
    }

    @Test
    void oneAddressGetsALimitedNumberOfFailedAttempts() throws Exception {
        User user = account("login-limit", true);

        login(user.getUsername(), "wrong-password", "10.2.1.1").andExpect(status().isUnauthorized());
        login(user.getUsername(), "wrong-password", "10.2.1.1").andExpect(status().isUnauthorized());

        // Past the limit even the right password is refused.
        login(user.getUsername(), "test-password", "10.2.1.1")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"));
        login(user.getUsername(), "test-password", "10.2.1.2").andExpect(status().isOk());

        clock.advance(Duration.ofMinutes(11));
        login(user.getUsername(), "test-password", "10.2.1.1").andExpect(status().isOk());
    }

    /** The waiting page signs in every few seconds, so only a wrong username or password may count. */
    @Test
    void aCorrectPasswordDoesNotCount() throws Exception {
        User approved = account("login-approved", true);
        User pending = account("login-pending", false);

        for (int i = 0; i < 3; i++) {
            login(approved.getUsername(), "test-password", "10.2.3.1").andExpect(status().isOk());
            login(pending.getUsername(), "test-password", "10.2.3.1")
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("ACCOUNT_PENDING"));
        }
    }

    @Test
    void theAnswerDoesNotDependOnWhetherTheAccountExists() throws Exception {
        User user = account("login-known", true);

        for (String[] attempt : new String[][] {{user.getUsername(), "10.2.2.1"}, {"login-ghost", "10.2.2.2"}}) {
            for (int i = 0; i < 2; i++) {
                login(attempt[0], "wrong-password", attempt[1])
                        .andExpect(status().isUnauthorized())
                        .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
            }
            login(attempt[0], "wrong-password", attempt[1])
                    .andExpect(status().isTooManyRequests())
                    .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"))
                    .andExpect(jsonPath("$.detail").value("Too many sign-in attempts"));
        }
    }
}
