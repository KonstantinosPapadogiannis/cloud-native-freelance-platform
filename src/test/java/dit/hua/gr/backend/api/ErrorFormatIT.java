package dit.hua.gr.backend.api;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ErrorFormatIT extends ApiTestBase {

    private static final MediaType PROBLEM = MediaType.valueOf("application/problem+json");

    @Test
    void unknownUrlReturnsProblemJson404() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        // Two segments on purpose: the single-segment form is still captured by the catch-all
        // GET /api/{status} in ApplicationController, which a later task removes.
        mvc.perform(get("/api/does-not-exist/nowhere").header("Authorization", bearer(tokenFor(u))))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(PROBLEM))
                .andExpect(jsonPath("$.code").value("NOT_FOUND"))
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void noTokenReturns401WithCode() throws Exception {
        mvc.perform(get("/api/project/my-projects"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(PROBLEM))
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void brokenJsonReturns400() throws Exception {
        mvc.perform(post("/api/register").contentType(MediaType.APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(PROBLEM))
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    void serverErrorHidesDetails() throws Exception {
        User u = createUser("client", Role.CLIENT, true);
        mvc.perform(get("/api/test-support/boom").header("Authorization", bearer(tokenFor(u))))
                .andExpect(status().isInternalServerError())
                .andExpect(content().contentTypeCompatibleWith(PROBLEM))
                .andExpect(jsonPath("$.code").value("INTERNAL"))
                .andExpect(content().string(not(containsString("secret"))));
    }

    @Test
    void garbageBearerTokenReturns401WithCode() throws Exception {
        mvc.perform(get("/api/project/my-projects").header("Authorization", "Bearer not-a-jwt"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith(PROBLEM))
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }
}
