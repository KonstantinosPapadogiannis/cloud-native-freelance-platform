package dit.hua.gr.backend.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

@TestPropertySource(properties = "app.registration.max-status-polls-per-minute=2")
class PendingStatusLimitIT extends ApiTestBase {

    @AfterEach
    void realTime() {
        clock.reset();
    }

    private ResultActions poll(String ip) throws Exception {
        return mvc.perform(post("/api/register/status")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("ticket", "no-such-ticket")))
                .with(request -> {
                    request.setRemoteAddr(ip);
                    return request;
                }));
    }

    @Test
    void oneAddressGetsALimitedNumberOfStatusPollsPerMinute() throws Exception {
        poll("10.2.2.1").andExpect(status().isNotFound());
        poll("10.2.2.1").andExpect(status().isNotFound());
        poll("10.2.2.1")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"));
        poll("10.2.2.2").andExpect(status().isNotFound());

        clock.advance(Duration.ofSeconds(61));
        poll("10.2.2.1").andExpect(status().isNotFound());
    }
}
