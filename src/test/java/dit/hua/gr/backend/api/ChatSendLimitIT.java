package dit.hua.gr.backend.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Duration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/** One account cannot flood a conversation: past the limit per minute the send is refused, for that sender only. */
@TestPropertySource(properties = "app.chat.max-sends-per-minute=3")
class ChatSendLimitIT extends ApiTestBase {

    @AfterEach
    void realTime() {
        clock.reset();
    }

    private ResultActions send(User sender, Project project, String content) throws Exception {
        return mvc.perform(post("/api/chat/" + project.getId() + "/send")
                .header("Authorization", bearer(tokenFor(sender)))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\":\"" + content + "\"}"));
    }

    @Test
    void aSenderGetsALimitedNumberOfMessagesPerMinute() throws Exception {
        User client = createUser("chat-limit-client", Role.CLIENT, true);
        User freelancer = createUser("chat-limit-freelancer", Role.FREELANCER, true);
        Project project = createProject(client, ProjectStatus.IN_PROGRESS);
        project.setFreelancer(freelancer);
        projects.save(project);

        for (int i = 0; i < 3; i++) {
            send(client, project, "message " + i).andExpect(status().isOk());
        }
        send(client, project, "one too many")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"));

        // The other side of the conversation has its own allowance.
        send(freelancer, project, "my turn").andExpect(status().isOk());

        clock.advance(Duration.ofSeconds(61));
        send(client, project, "a minute later").andExpect(status().isOk());
    }
}
