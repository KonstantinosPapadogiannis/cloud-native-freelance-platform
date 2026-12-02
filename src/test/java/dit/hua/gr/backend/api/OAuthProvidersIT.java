package dit.hua.gr.backend.api;

import static org.hamcrest.Matchers.endsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

class OAuthProvidersIT extends ApiTestBase {

    private static final String PATH = "/api/public/auth/providers";

    @Test
    void noKeysMeansNoProviders() throws Exception {
        mvc.perform(get(PATH)).andExpect(status().isOk()).andExpect(content().json("[]", true));
    }

    @Test
    void startingAProviderWhoseKeysAreGoneExplainsItOnTheSignInPage() throws Exception {
        mvc.perform(get("/api/oauth/github/start"))
                .andExpect(status().isFound())
                .andExpect(header().string(
                                "Location", endsWith("/login?oauth_error=OAUTH_PROVIDER_ERROR&provider=github")));
    }

    @Nested
    @TestPropertySource(
            properties = {
                "app.oauth.github.client-id=github-id",
                "app.oauth.github.client-secret=github-secret",
                "app.oauth.google.client-id=google-id-without-a-secret"
            })
    class WithKeys extends ApiTestBase {

        @Test
        void onlyFullyConfiguredProvidersAreListed() throws Exception {
            mvc.perform(get(PATH))
                    .andExpect(status().isOk())
                    .andExpect(content().json("[{\"id\":\"github\",\"name\":\"GitHub\"}]", true));
        }
    }
}
