package dit.hua.gr.backend.knowledge;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/** The knowledge service is switched off, which is the default. */
class KnowledgeSearchDisabledIT extends ApiTestBase {

    @Test
    void searchAnswers503() throws Exception {
        String client = bearer(tokenFor(createUser("search-off", Role.CLIENT, true)));

        mvc.perform(post("/api/knowledge/search")
                        .header("Authorization", client)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"κανόνες\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("KNOWLEDGE_UNAVAILABLE"));
    }
}
