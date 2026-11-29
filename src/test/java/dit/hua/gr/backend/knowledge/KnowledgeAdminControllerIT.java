package dit.hua.gr.backend.knowledge;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The knowledge service is switched on but nothing listens at its address. */
@TestPropertySource(properties = {
        "knowledge.enabled=true",
        "knowledge.url=http://127.0.0.1:1",
        "knowledge.service-key=test-key"
})
class KnowledgeAdminControllerIT extends ApiTestBase {

    private static final String REINDEX = "/api/admin/knowledge/reindex";

    @Test
    void startupSucceedsWhenServiceIsDown() throws Exception {
        mvc.perform(get("/api/public/policies")).andExpect(status().isOk());
    }

    @Test
    void reindexReturns503WhenServiceIsDown() throws Exception {
        String admin = bearer(tokenFor(createUser("knowledge-admin", Role.ADMIN, true)));

        mvc.perform(post(REINDEX).header("Authorization", admin))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("KNOWLEDGE_UNAVAILABLE"));
    }

    @Test
    void reindexIsAdminOnly() throws Exception {
        for (Role role : new Role[]{Role.CLIENT, Role.FREELANCER}) {
            String token = bearer(tokenFor(createUser("knowledge-" + role, role, true)));

            mvc.perform(post(REINDEX).header("Authorization", token)).andExpect(status().isForbidden());
        }
        mvc.perform(post(REINDEX)).andExpect(status().isUnauthorized());
    }
}
