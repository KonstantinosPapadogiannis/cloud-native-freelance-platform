package dit.hua.gr.backend.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Notification;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.NotificationRepository;
import dit.hua.gr.backend.service.NotificationService;
import dit.hua.gr.backend.support.ApiTestBase;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class NotificationApiIT extends ApiTestBase {

    @Autowired NotificationService notificationService;
    @Autowired NotificationRepository notifications;

    User client;

    @BeforeEach
    void setUp() {
        client = createUser("client", Role.CLIENT, true);
    }

    @Test
    void listReturnsTypeAndParamsWithoutMessage() throws Exception {
        notificationService.notify(client, NotificationType.PROJECT_APPROVED,
                Map.of("projectId", "5", "projectTitle", "Site"));

        mvc.perform(get("/api/notifications").header("Authorization", bearer(tokenFor(client))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].type").value("PROJECT_APPROVED"))
                .andExpect(jsonPath("$[0].params.projectTitle").value("Site"))
                .andExpect(jsonPath("$[0].message").doesNotExist())
                .andExpect(jsonPath("$[0].timestamp").value(
                        org.hamcrest.Matchers.matchesPattern(".*(Z|[+-]\\d\\d:\\d\\d)$")));
    }

    @Test
    void legacyRowWithNullParamsIsListed() throws Exception {
        Notification legacy = new Notification();
        legacy.setUser(client);
        legacy.setMessage("Old English text");
        legacy.setType(NotificationType.APPLICATION_RECEIVED);
        legacy.setParams(null);
        notifications.save(legacy);

        mvc.perform(get("/api/notifications").header("Authorization", bearer(tokenFor(client))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].params").isMap())
                .andExpect(jsonPath("$[0].params").isEmpty())
                .andExpect(jsonPath("$[0].message").doesNotExist());
    }
}
