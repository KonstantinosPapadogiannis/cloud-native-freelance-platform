package dit.hua.gr.backend.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

@TestPropertySource(properties = "app.registration.max-per-hour=2")
class RegistrationLimitIT extends ApiTestBase {

    @AfterEach
    void realTime() {
        clock.reset();
    }

    private ResultActions send(String path, Map<String, String> body, String ip) throws Exception {
        return mvc.perform(post(path)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body))
                .with(request -> {
                    request.setRemoteAddr(ip);
                    return request;
                }));
    }

    private ResultActions register(String username, String email, String ip) throws Exception {
        return send(
                "/api/register",
                Map.of("username", username, "email", email, "password", "test-password", "role", "CLIENT"),
                ip);
    }

    private ResultActions registerNew(String ip) throws Exception {
        String name = "limit-" + UUID.randomUUID().toString().substring(0, 12);
        return register(name, name + "@example.test", ip);
    }

    @Test
    void oneAddressGetsALimitedNumberOfSignUpsPerHour() throws Exception {
        User existing = createUser("limit-taken", Role.CLIENT, true);

        registerNew("10.1.1.1").andExpect(status().isCreated());
        register("limit-other", existing.getEmail(), "10.1.1.1")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EMAIL_TAKEN"));

        // Past the limit a taken address is no longer reported.
        register("limit-other", existing.getEmail(), "10.1.1.1")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"));
        send("/api/oauth/register", Map.of("username", "limit-provider", "role", "CLIENT"), "10.1.1.1")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"));
        registerNew("10.1.1.2").andExpect(status().isCreated());

        clock.advance(Duration.ofMinutes(61));
        registerNew("10.1.1.1").andExpect(status().isCreated());
    }
}
