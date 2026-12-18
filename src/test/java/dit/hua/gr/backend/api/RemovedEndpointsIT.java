package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;

class RemovedEndpointsIT extends ApiTestBase {

    private static final String BODY = "{\"to\":\"a@example.test\",\"subject\":\"s\",\"content\":\"c\"}";

    @Autowired
    ApplicationRepository applications;

    private int statusFor(User u, AbstractMockHttpServletRequestBuilder<?> request) throws Exception {
        return mvc.perform(request.header("Authorization", bearer(tokenFor(u))))
                .andReturn()
                .getResponse()
                .getStatus();
    }

    @Test
    void usernameAliasesAreGone() throws Exception {
        User admin = createUser("admin", Role.ADMIN, true);
        User client = createUser("client", Role.CLIENT, true);
        User freelancer = createUser("freelancer", Role.FREELANCER, true);
        Project p = createProject(client, ProjectStatus.APPROVED);

        for (User u : new User[] {freelancer, client, admin}) {
            String apply = "/api/project/" + p.getId() + "/apply/" + u.getUsername();
            int plain =
                    statusFor(u, post(apply).contentType(MediaType.TEXT_PLAIN).content("Hi"));
            int withCv = statusFor(u, multipart(apply + "/with-cv").param("coverLetter", "Hi"));
            int asFreelancer = statusFor(u, get("/api/freelancer/" + u.getUsername() + "/my-applications"));
            int asClient = statusFor(u, get("/api/client/" + u.getUsername() + "/my-applications"));

            for (int s : new int[] {plain, withCv, asFreelancer, asClient}) {
                assertThat(s).as(u.getUsername()).isIn(403, 404);
            }
            if (u == freelancer) {
                assertThat(new int[] {plain, withCv, asFreelancer}).containsOnly(404);
            }
            if (u == client) {
                assertThat(asClient).isEqualTo(404);
            }
        }
        assertThat(applications.findByProject(p)).isEmpty();
    }

    @Test
    void testEmailEndpointsAreGone() throws Exception {
        String auth = bearer(tokenFor(createUser("client", Role.CLIENT, true)));
        mvc.perform(post("/api/test-email/send")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(BODY))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/test-email/send-verification")
                        .header("Authorization", auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(BODY))
                .andExpect(status().isNotFound());
    }

    @Test
    void notificationTestEndpointIsGone() throws Exception {
        String auth = bearer(tokenFor(createUser("client", Role.CLIENT, true)));
        mvc.perform(post("/api/notifications/test").header("Authorization", auth))
                .andExpect(status().isNotFound());
    }

    @Test
    void catchAllMappingsAreGone() throws Exception {
        String auth = bearer(tokenFor(createUser("admin", Role.ADMIN, true)));
        mvc.perform(get("/api/WAITING").header("Authorization", auth)).andExpect(status().isNotFound());
        mvc.perform(delete("/api/1").header("Authorization", auth)).andExpect(status().isNotFound());
    }

    @Test
    void corsDoesNotAllowWildcardOrForeignOrigin() throws Exception {
        mvc.perform(options("/api/project/available")
                        .header("Origin", "https://evil.example")
                        .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isForbidden())
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));

        mvc.perform(options("/api/project/available")
                        .header("Origin", "http://localhost:3000")
                        .header("Access-Control-Request-Method", "GET"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:3000"));
    }

    @Test
    void cvDownloadDoesNotEmitWildcardCors() throws Exception {
        // The download handler used to hard-code Access-Control-Allow-Origin: *.
        var result = mvc.perform(get("/api/application/999999/download-cv").header("Origin", "https://evil.example"))
                .andReturn();
        assertNotEquals("*", result.getResponse().getHeader("Access-Control-Allow-Origin"));
    }
}
