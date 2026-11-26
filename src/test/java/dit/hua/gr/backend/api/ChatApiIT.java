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

    private ResultActions readPaged(User u, Integer projectId, String query) throws Exception {
        return mvc.perform(get("/api/chat/" + projectId + "/messages?" + query)
                .header("Authorization", bearer(tokenFor(u))));
    }

    @Test
    void timestampIsIsoWithOffset() throws Exception {
        send(client, project.getId(), "hello").andExpect(status().isOk())
                .andExpect(jsonPath("$.timestamp").value(
                        org.hamcrest.Matchers.matchesPattern("^\\d{4}-\\d\\d-\\d\\dT[\\d:.]+(Z|[+-]\\d\\d:\\d\\d)$")));
        read(client, project.getId()).andExpect(jsonPath("$[0].timestamp").value(
                org.hamcrest.Matchers.matchesPattern("^\\d{4}-\\d\\d-\\d\\dT[\\d:.]+(Z|[+-]\\d\\d:\\d\\d)$")));
    }

    @Test
    void sizeOneReturnsOnlyTheNewestMessage() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        send(freelancer, project.getId(), "second").andExpect(status().isOk());

        readPaged(client, project.getId(), "size=1").andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].content").value("second"));
    }

    @Test
    void secondPageReturnsTheOlderMessage() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        send(freelancer, project.getId(), "second").andExpect(status().isOk());

        readPaged(client, project.getId(), "page=1&size=1").andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].content").value("first"));
    }

    @Test
    void pageContentIsInAscendingTimeOrder() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        send(freelancer, project.getId(), "second").andExpect(status().isOk());

        readPaged(client, project.getId(), "size=2").andExpect(jsonPath("$[0].content").value("first"))
                .andExpect(jsonPath("$[1].content").value("second"));
    }

    @Test
    void totalCountHeaderIsSet() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        send(freelancer, project.getId(), "second").andExpect(status().isOk());

        readPaged(client, project.getId(), "size=1")
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                        .string("X-Total-Count", "2"));
    }

    @Test
    void invalidPagingReturns400() throws Exception {
        for (String q : new String[] {"size=0", "size=-1", "page=-1"}) {
            readPaged(client, project.getId(), q).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
    }

    @Test
    void hugeSizeIsClampedAndStillOk() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        readPaged(client, project.getId(), "size=100000").andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void blankMessageReturns400() throws Exception {
        send(client, project.getId(), "   ").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        read(client, project.getId()).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void messageOver2000CharsReturns400() throws Exception {
        send(client, project.getId(), "x".repeat(2001)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        send(client, project.getId(), "x".repeat(2000)).andExpect(status().isOk());
    }

    // ---- conversation list ----

    private ResultActions conversations(User u) throws Exception {
        return mvc.perform(get("/api/conversations").header("Authorization", bearer(tokenFor(u))));
    }

    @Test
    void clientSeesOnlyOwnConversations() throws Exception {
        User secondFreelancer = createUser("freelancer3", Role.FREELANCER, true);
        inProgress(otherClient, secondFreelancer);

        conversations(client).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].projectId").value(project.getId()))
                .andExpect(jsonPath("$[0].projectTitle").value("Test project"))
                .andExpect(jsonPath("$[0].counterpartUsername").value(freelancer.getUsername()));
        conversations(otherClient).andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void freelancerSeesAssignedProject() throws Exception {
        conversations(freelancer).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].projectId").value(project.getId()))
                .andExpect(jsonPath("$[0].counterpartUsername").value(client.getUsername()));
        conversations(rejectedFreelancer).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void conversationShowsLastMessage() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        send(freelancer, project.getId(), "latest").andExpect(status().isOk());

        conversations(client).andExpect(jsonPath("$[0].lastMessage").value("latest"))
                .andExpect(jsonPath("$[0].lastMessageAt").value(
                        org.hamcrest.Matchers.matchesPattern(".*(Z|[+-]\\d\\d:\\d\\d)$")));
    }

    @Test
    void projectWithoutMessagesStillListedWithNulls() throws Exception {
        conversations(client).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].lastMessage").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$[0].lastMessageAt").value(org.hamcrest.Matchers.nullValue()));
    }

    @Test
    void conversationsAreOrderedByLastMessageDescAndEmptyOnesLast() throws Exception {
        Project second = inProgress(client, freelancer);
        Project silent = inProgress(client, freelancer);
        send(client, project.getId(), "older").andExpect(status().isOk());
        send(client, second.getId(), "newer").andExpect(status().isOk());

        conversations(client).andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].projectId").value(second.getId()))
                .andExpect(jsonPath("$[1].projectId").value(project.getId()))
                .andExpect(jsonPath("$[2].projectId").value(silent.getId()));
    }

    @Test
    void completedProjectConversationIsListed() throws Exception {
        project.setProjectStatus(ProjectStatus.COMPLETED);
        projects.save(project);
        conversations(client).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].projectStatus").value("COMPLETED"));
    }

    @Test
    void adminGets403AndAnonymousGets401() throws Exception {
        conversations(admin).andExpect(status().isForbidden());
        mvc.perform(get("/api/conversations")).andExpect(status().isUnauthorized());
    }

    @Test
    void readReceiptsAndUnreadCount() throws Exception {
        send(client, project.getId(), "hello").andExpect(status().isOk());
        mvc.perform(get("/api/conversations").header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(jsonPath("$[0].unreadCount").value(1))
                .andExpect(jsonPath("$[0].lastMessageSender").value(client.getUsername()));
        read(client, project.getId()).andExpect(jsonPath("$[0].readAt").doesNotExist());
        mvc.perform(post("/api/chat/" + project.getId() + "/read").header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.updated").value(1));
        read(client, project.getId()).andExpect(jsonPath("$[0].readAt").exists());
        mvc.perform(get("/api/conversations").header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(jsonPath("$[0].unreadCount").value(0));
    }

    private ResultActions notificationsOf(User u) throws Exception {
        return mvc.perform(get("/api/notifications").header("Authorization", bearer(tokenFor(u))));
    }

    private ResultActions markChatRead(User u, Integer projectId) throws Exception {
        return mvc.perform(post("/api/chat/" + projectId + "/read").header("Authorization", bearer(tokenFor(u))));
    }

    @Test
    void unreadMessagesOfAProjectShareOneNotification() throws Exception {
        Project other = inProgress(otherClient, freelancer);
        send(client, project.getId(), "one").andExpect(status().isOk());
        send(otherClient, other.getId(), "elsewhere").andExpect(status().isOk());
        send(client, project.getId(), "two").andExpect(status().isOk());

        notificationsOf(freelancer).andExpect(jsonPath("$.length()").value(2))
                // The refreshed one moves to the top.
                .andExpect(jsonPath("$[0].params.projectId").value(String.valueOf(project.getId())))
                .andExpect(jsonPath("$[1].params.projectId").value(String.valueOf(other.getId())));
    }

    @Test
    void readingTheChatClearsItsNotificationAndTheNextMessageNotifiesAgain() throws Exception {
        Project other = inProgress(otherClient, freelancer);
        send(client, project.getId(), "one").andExpect(status().isOk());
        send(otherClient, other.getId(), "elsewhere").andExpect(status().isOk());

        markChatRead(freelancer, project.getId()).andExpect(status().isOk());

        String mine = "$[?(@.params.projectId=='" + project.getId() + "')].read";
        String theirs = "$[?(@.params.projectId=='" + other.getId() + "')].read";
        notificationsOf(freelancer)
                .andExpect(jsonPath(mine).value(true))
                .andExpect(jsonPath(theirs).value(false));

        send(client, project.getId(), "two").andExpect(status().isOk());
        notificationsOf(freelancer).andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].read").value(false));
    }
}
