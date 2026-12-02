package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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

    @Autowired
    NotificationService notificationService;

    @Autowired
    NotificationRepository notifications;

    User client;

    @BeforeEach
    void setUp() {
        client = createUser("client", Role.CLIENT, true);
    }

    @Test
    void listReturnsTypeAndParamsWithoutMessage() throws Exception {
        notificationService.notify(
                client, NotificationType.PROJECT_APPROVED, Map.of("projectId", "5", "projectTitle", "Site"));

        mvc.perform(get("/api/notifications").header("Authorization", bearer(tokenFor(client))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].type").value("PROJECT_APPROVED"))
                .andExpect(jsonPath("$[0].params.projectTitle").value("Site"))
                .andExpect(jsonPath("$[0].message").doesNotExist())
                .andExpect(jsonPath("$[0].timestamp")
                        .value(org.hamcrest.Matchers.matchesPattern(".*(Z|[+-]\\d\\d:\\d\\d)$")));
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

    private Notification unreadFor(User u) {
        return notificationService.notify(
                u, NotificationType.PROJECT_APPROVED, Map.of("projectId", "1", "projectTitle", "Site"));
    }

    @Test
    void otherUserCannotMarkNotificationAsRead() throws Exception {
        User other = createUser("other", Role.FREELANCER, true);
        Notification n = unreadFor(client);

        mvc.perform(put("/api/notifications/" + n.getId() + "/read").header("Authorization", bearer(tokenFor(other))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));

        assertThat(notifications.findById(n.getId()).orElseThrow().isRead()).isFalse();
    }

    @Test
    void ownerMarksNotificationAsRead() throws Exception {
        Notification n = unreadFor(client);

        mvc.perform(put("/api/notifications/" + n.getId() + "/read").header("Authorization", bearer(tokenFor(client))))
                .andExpect(status().isOk());

        assertThat(notifications.findById(n.getId()).orElseThrow().isRead()).isTrue();
    }

    @Test
    void markUnknownNotificationReturns404() throws Exception {
        mvc.perform(put("/api/notifications/999999/read").header("Authorization", bearer(tokenFor(client))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void unreadCountReturnsNumberForEachRole() throws Exception {
        for (Role role : new Role[] {Role.CLIENT, Role.FREELANCER, Role.ADMIN}) {
            User u = createUser("counter", role, true);
            unreadFor(u);
            mvc.perform(get("/api/notifications/unread-count").header("Authorization", bearer(tokenFor(u))))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$").value(1));
        }
    }
}
