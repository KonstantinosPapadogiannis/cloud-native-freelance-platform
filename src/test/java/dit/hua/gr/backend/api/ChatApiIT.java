package dit.hua.gr.backend.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

class ChatApiIT extends ApiTestBase {

    User client, otherClient, freelancer, rejectedFreelancer, admin;
    Project project;

    @BeforeEach
    void setUp() {
        client = createUser("client", Role.CLIENT, true);
        otherClient = createUser("client2", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
        rejectedFreelancer = createUser("freelancer2", Role.FREELANCER, true);
        admin = createUser("admin", Role.ADMIN, true);
        project = inProgress(client, freelancer);
    }

    private Project inProgress(User c, User f) {
        Project p = createProject(c, ProjectStatus.IN_PROGRESS);
        p.setFreelancer(f);
        return projects.save(p);
    }

    private ResultActions read(User u, Integer projectId) throws Exception {
        return mvc.perform(get("/api/chat/" + projectId + "/messages").header("Authorization", bearer(tokenFor(u))));
    }

    private ResultActions send(User u, Integer projectId, String content) throws Exception {
        return mvc.perform(post("/api/chat/" + projectId + "/send").header("Authorization", bearer(tokenFor(u)))
                .contentType(MediaType.APPLICATION_JSON).content("{\"content\":\"" + content + "\"}"));
    }

    @Test
    void unrelatedClientCannotReadChat() throws Exception {
        read(otherClient, project.getId()).andExpect(status().isForbidden());
    }

    @Test
    void rejectedFreelancerCannotReadChat() throws Exception {
        read(rejectedFreelancer, project.getId()).andExpect(status().isForbidden());
    }

    @Test
    void adminCannotReadChat() throws Exception {
        read(admin, project.getId()).andExpect(status().isForbidden());
    }

    @Test
    void unrelatedClientCannotSend() throws Exception {
        send(otherClient, project.getId(), "hi").andExpect(status().isForbidden());
    }

    @Test
    void participantsCanReadAndSend() throws Exception {
        send(client, project.getId(), "hello").andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("hello"));
        send(freelancer, project.getId(), "hi back").andExpect(status().isOk());
        read(client, project.getId()).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));
        read(freelancer, project.getId()).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));
    }

    @Test
    void sendOnProjectWithoutFreelancerReturns409WithBody() throws Exception {
        Project open = createProject(client, ProjectStatus.APPROVED);
        send(client, open.getId(), "anyone?").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CHAT_UNAVAILABLE"));
    }

    @Test
    void readOnProjectWithoutFreelancerReturnsEmptyList() throws Exception {
        Project open = createProject(client, ProjectStatus.APPROVED);
        read(client, open.getId()).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void sendOnCompletedProjectReturns409ButReadStillWorks() throws Exception {
        send(client, project.getId(), "before").andExpect(status().isOk());
        project.setProjectStatus(ProjectStatus.COMPLETED);
        projects.save(project);

        send(client, project.getId(), "after").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CHAT_UNAVAILABLE"));
        read(freelancer, project.getId()).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void readOnUnknownProjectReturns403() throws Exception {
        read(client, 999999).andExpect(status().isForbidden());
    }
}
