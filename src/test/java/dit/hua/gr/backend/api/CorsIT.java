package dit.hua.gr.backend.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/** Cross-origin calls are accepted only from the origin of APP_BASE_URL. */
@TestPropertySource(properties = "app.base-url=https://Ergohub.Example.test:443/app/")
class CorsIT extends ApiTestBase {

    private ResultActions preflight(String origin) throws Exception {
        return mvc.perform(options("/api/login")
                .header(HttpHeaders.ORIGIN, origin)
                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "POST"));
    }

    @Test
    void theOriginOfTheBaseUrlIsAllowed() throws Exception {
        preflight("https://ergohub.example.test")
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "https://ergohub.example.test"))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "http://localhost:3000",
                "https://ergohub.duckdns.org",
                "http://ergohub.example.test",
                "https://ergohub.example.test:8443"
            })
    void everyOtherOriginIsRefused(String origin) throws Exception {
        preflight(origin)
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN));
    }
}
