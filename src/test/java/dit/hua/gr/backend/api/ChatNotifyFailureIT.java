package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.service.NotificationService;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** A message and the recipient's notification about it are stored together or not at all. */
class ChatNotifyFailureIT extends ApiTestBase {

    @MockitoSpyBean
    NotificationService notifications;

    @Autowired
    ChatMessageRepository messages;

    @Test
    void aFailedNotificationLeavesNoMessageBehindToBeSentAgain() throws Exception {
        User client = createUser("client", Role.CLIENT, true);
        User freelancer = createUser("freelancer", Role.FREELANCER, true);
        Project project = createProject(client, ProjectStatus.IN_PROGRESS);
        project.setFreelancer(freelancer);
        projects.save(project);
        doThrow(new IllegalStateException("database down"))
                .when(notifications)
                .notifyNewMessage(any(), anyInt(), any());

        mvc.perform(post("/api/chat/" + project.getId() + "/send")
                        .header("Authorization", bearer(tokenFor(client)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"hello\"}"))
                .andExpect(status().isInternalServerError());

        assertThat(messages.existsByProjectAndFreelancer(project, freelancer)).isFalse();
    }
}
