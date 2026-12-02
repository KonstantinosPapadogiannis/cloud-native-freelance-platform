package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.NotificationRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Lifecycle events (N-01..N-09) create notifications inside the services; asserted as the recipient. */
class LifecycleNotificationIT extends ApiTestBase {

    @Autowired
    dit.hua.gr.backend.repository.MailRepository mails;

    @Autowired
    ApplicationRepository applications;

    @Autowired
    NotificationRepository notifications;

    User admin, client, freelancer, otherFreelancer;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
        otherFreelancer = createUser("freelancer2", Role.FREELANCER, true);
    }

    private ResultActions send(User u, MockHttpServletRequestBuilder b, String body) throws Exception {
        b = b.header("Authorization", bearer(tokenFor(u)));
        if (body != null) {
            b = b.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(b);
    }

    private ResultActions inbox(User u) throws Exception {
        return mvc.perform(get("/api/notifications").header("Authorization", bearer(tokenFor(u))));
    }

    private Application createApplication(Project p, User f) {
        Application a = new Application();
        a.setProject(p);
        a.setFreelancer(f);
        a.setCover_letter("Hello");
        a.setCreated_at(java.time.LocalDateTime.now());
        a.setApplicationStatus(ApplicationStatus.WAITING);
        return applications.save(a);
    }

    @Test
    void registeringAFreelancerNotifiesAdmins() throws Exception {
        String name = "newbie-" + System.nanoTime();
        String body = json.writeValueAsString(Map.of(
                "username", name, "email", name + "@example.test", "password", "Passw0rd!x", "role", "FREELANCER"));
        mvc.perform(post("/api/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated());

        inbox(admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.type=='USER_REGISTERED' && @.params.username=='" + name + "')]")
                        .isNotEmpty())
                .andExpect(
                        jsonPath("$[?(@.type=='USER_REGISTERED')].params.role").value("FREELANCER"));
        mvc.perform(get("/api/notifications/unread-count").header("Authorization", bearer(tokenFor(admin))))
                .andExpect(jsonPath("$").value(1));
    }

    @Test
    void verifyingAUserNotifiesThatUser() throws Exception {
        User pending = createUser("pending", Role.FREELANCER, false);
        send(
                        admin,
                        put("/api/user/" + pending.getUsername() + "/verify"),
                        "{\"verified\":true,\"reason\":\"Documents checked\"}")
                .andExpect(status().isOk());

        inbox(pending)
                .andExpect(jsonPath("$[0].type").value("ACCOUNT_APPROVED"))
                .andExpect(jsonPath("$[0].params.reason").value("Documents checked"));
    }

    @Test
    void revokingNotifiesWithAccountRevoked() throws Exception {
        send(
                        admin,
                        put("/api/user/" + freelancer.getUsername() + "/verify"),
                        "{\"verified\":false,\"reason\":\"Revoked\"}")
                .andExpect(status().isOk());

        // the revoked user can no longer call the API, so read the row directly
        var rows = notifications.findByUserOrderByTimestampDesc(freelancer);
        org.assertj.core.api.Assertions.assertThat(rows).hasSize(1);
        org.assertj.core.api.Assertions.assertThat(rows.get(0).getType())
                .isEqualTo(dit.hua.gr.backend.model.NotificationType.ACCOUNT_REVOKED);
        org.assertj.core.api.Assertions.assertThat(rows.get(0).getParams()).contains("Revoked");
    }

    @Test
    void revokingAnApprovedAccountEmailsTheReasonAndTheAppealAddress() throws Exception {
        User approved = createUser("approved", Role.FREELANCER, true);
        String reason = "α".repeat(1000);
        send(
                        admin,
                        put("/api/user/" + approved.getUsername() + "/verify"),
                        "{\"verified\":false,\"reason\":\"" + reason + "\"}")
                .andExpect(status().isOk());

        var sent = mails.findByRecipientOrderBySentAtDesc(approved.getEmail());
        org.assertj.core.api.Assertions.assertThat(sent).hasSize(1);
        org.assertj.core.api.Assertions.assertThat(sent.get(0).getContent())
                .contains(reason, "14 ημέρες", "contact@ergohub.local");
    }

    @Test
    void refusingAPendingAccountSendsNoRevocationEmail() throws Exception {
        User pending = createUser("waiting", Role.FREELANCER, false);
        send(
                        admin,
                        put("/api/user/" + pending.getUsername() + "/verify"),
                        "{\"verified\":false,\"reason\":\"Not yet\"}")
                .andExpect(status().isOk());

        org.assertj.core.api.Assertions.assertThat(mails.findByRecipientOrderBySentAtDesc(pending.getEmail()))
                .isEmpty();
    }

    @Test
    void creatingAProjectNotifiesAdmins() throws Exception {
        send(
                        client,
                        post("/api/project/post"),
                        "{\"title\":\"Lifecycle site\",\"description\":\"d\",\"budget\":500,\"deadline\":\""
                                + java.time.LocalDate.now().plusDays(10) + "\"}")
                .andExpect(status().isOk());

        inbox(admin)
                .andExpect(jsonPath("$[?(@.type=='PROJECT_SUBMITTED')].params.projectTitle")
                        .value("Lifecycle site"))
                .andExpect(jsonPath("$[?(@.type=='PROJECT_SUBMITTED')].params.username")
                        .value(client.getUsername()));
    }

    @Test
    void approvingAndDenyingNotifyTheClient() throws Exception {
        Project p1 = createProject(client, ProjectStatus.PENDING);
        Project p2 = createProject(client, ProjectStatus.PENDING);
        send(admin, put("/api/project/" + p1.getId() + "/approve"), "{\"reason\":\"Looks good\"}")
                .andExpect(status().isOk());
        send(admin, put("/api/project/" + p2.getId() + "/deny"), "{\"reason\":\"Too vague\"}")
                .andExpect(status().isOk());

        inbox(client)
                .andExpect(jsonPath("$[?(@.type=='PROJECT_APPROVED')].params.reason")
                        .value("Looks good"))
                .andExpect(
                        jsonPath("$[?(@.type=='PROJECT_DENIED')].params.reason").value("Too vague"))
                .andExpect(jsonPath("$[?(@.type=='PROJECT_DENIED')].params.projectId")
                        .value(String.valueOf(p2.getId())));
    }

    @Test
    void acceptingOneApplicationNotifiesTheAutoRejectedApplicant() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        Application winner = createApplication(p, freelancer);
        createApplication(p, otherFreelancer);

        send(client, put("/api/application/" + winner.getId() + "/approve"), null)
                .andExpect(status().isOk());

        inbox(otherFreelancer)
                .andExpect(jsonPath("$[?(@.type=='APPLICATION_REJECTED')]").value(org.hamcrest.Matchers.hasSize(1)))
                .andExpect(jsonPath("$[0].params.projectTitle").value("Test project"));
        inbox(freelancer)
                .andExpect(jsonPath("$[?(@.type=='APPLICATION_REJECTED')]").isEmpty());
    }

    @Test
    void reportingNotifiesAdmins() throws Exception {
        Project p = createProject(client, ProjectStatus.IN_PROGRESS);
        send(client, post("/api/report"), "{\"projectId\":" + p.getId() + ",\"reason\":\"Not delivered\"}")
                .andExpect(status().isCreated());

        inbox(admin)
                .andExpect(jsonPath("$[?(@.type=='REPORT_SUBMITTED')].params.username")
                        .value(client.getUsername()));
    }

    private Project createAssignedProject(ProjectStatus status) {
        Project p = createProject(client, status);
        p.setFreelancer(freelancer);
        return projects.save(p);
    }

    private long completionsFor(User u) {
        return notifications.findByUserOrderByTimestampDesc(u).stream()
                .filter(n -> n.getType() == NotificationType.PROJECT_COMPLETED)
                .count();
    }

    private void completeAndExpectOnly(User actor, User recipient) throws Exception {
        Project p = createAssignedProject(ProjectStatus.IN_PROGRESS);

        send(actor, put("/api/project/" + p.getId() + "/complete"), null).andExpect(status().isOk());

        for (User u : new User[] {admin, client, freelancer, otherFreelancer}) {
            assertThat(completionsFor(u)).as(u.getUsername()).isEqualTo(u == recipient ? 1 : 0);
        }
        inbox(recipient)
                .andExpect(jsonPath("$[0].type").value("PROJECT_COMPLETED"))
                .andExpect(jsonPath("$[0].params.projectId").value(String.valueOf(p.getId())))
                .andExpect(jsonPath("$[0].params.projectTitle").value("Test project"));
    }

    @Test
    void completionByTheFreelancerNotifiesOnlyTheClient() throws Exception {
        completeAndExpectOnly(freelancer, client);
    }

    @Test
    void completionByTheClientNotifiesOnlyTheFreelancer() throws Exception {
        completeAndExpectOnly(client, freelancer);
    }

    @Test
    void completionByAnAdminNotifiesOnlyTheClient() throws Exception {
        completeAndExpectOnly(admin, client);
    }

    @Test
    void rejectedCompletionNotifiesNobody() throws Exception {
        Project running = createAssignedProject(ProjectStatus.IN_PROGRESS);
        Project notStarted = createAssignedProject(ProjectStatus.APPROVED);

        send(otherFreelancer, put("/api/project/" + running.getId() + "/complete"), null)
                .andExpect(status().isForbidden());
        send(client, put("/api/project/" + notStarted.getId() + "/complete"), null)
                .andExpect(status().isConflict());

        for (User u : new User[] {admin, client, freelancer, otherFreelancer}) {
            assertThat(completionsFor(u)).as(u.getUsername()).isZero();
        }
    }

    @Test
    void actionsSucceedWhenNoAdminExists() throws Exception {
        notifications.deleteAll();
        users.deleteAll(users.findByRole(Role.ADMIN));

        String name = "solo-" + System.nanoTime();
        String body = json.writeValueAsString(
                Map.of("username", name, "email", name + "@example.test", "password", "Passw0rd!x", "role", "CLIENT"));
        mvc.perform(post("/api/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated());
    }
}
