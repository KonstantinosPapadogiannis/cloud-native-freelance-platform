package dit.hua.gr.backend.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.LocalDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

class ChatApiIT extends ApiTestBase {

    @Autowired
    ApplicationRepository applications;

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
        return mvc.perform(post("/api/chat/" + projectId + "/send")
                .header("Authorization", bearer(tokenFor(u)))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\":\"" + content + "\"}"));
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
        send(client, project.getId(), "hello")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("hello"));
        send(freelancer, project.getId(), "hi back").andExpect(status().isOk());
        read(client, project.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
        read(freelancer, project.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
    }

    @Test
    void sendOnProjectWithoutFreelancerReturns409WithBody() throws Exception {
        Project open = createProject(client, ProjectStatus.APPROVED);
        send(client, open.getId(), "anyone?")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CHAT_UNAVAILABLE"));
    }

    @Test
    void readOnProjectWithoutFreelancerReturnsEmptyList() throws Exception {
        Project open = createProject(client, ProjectStatus.APPROVED);
        read(client, open.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void sendOnCompletedProjectReturns409ButReadStillWorks() throws Exception {
        send(client, project.getId(), "before").andExpect(status().isOk());
        project.setProjectStatus(ProjectStatus.COMPLETED);
        projects.save(project);

        send(client, project.getId(), "after")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CHAT_UNAVAILABLE"));
        read(freelancer, project.getId())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void readOnUnknownProjectReturns403() throws Exception {
        read(client, 999999).andExpect(status().isForbidden());
    }

    private ResultActions readPaged(User u, Integer projectId, String query) throws Exception {
        return mvc.perform(
                get("/api/chat/" + projectId + "/messages?" + query).header("Authorization", bearer(tokenFor(u))));
    }

    @Test
    void timestampIsIsoWithOffset() throws Exception {
        send(client, project.getId(), "hello")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timestamp")
                        .value(org.hamcrest.Matchers.matchesPattern(
                                "^\\d{4}-\\d\\d-\\d\\dT[\\d:.]+(Z|[+-]\\d\\d:\\d\\d)$")));
        read(client, project.getId())
                .andExpect(jsonPath("$[0].timestamp")
                        .value(org.hamcrest.Matchers.matchesPattern(
                                "^\\d{4}-\\d\\d-\\d\\dT[\\d:.]+(Z|[+-]\\d\\d:\\d\\d)$")));
    }

    @Test
    void sizeOneReturnsOnlyTheNewestMessage() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        send(freelancer, project.getId(), "second").andExpect(status().isOk());

        readPaged(client, project.getId(), "size=1")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].content").value("second"));
    }

    @Test
    void secondPageReturnsTheOlderMessage() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        send(freelancer, project.getId(), "second").andExpect(status().isOk());

        readPaged(client, project.getId(), "page=1&size=1")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].content").value("first"));
    }

    @Test
    void pageContentIsInAscendingTimeOrder() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        send(freelancer, project.getId(), "second").andExpect(status().isOk());

        readPaged(client, project.getId(), "size=2")
                .andExpect(jsonPath("$[0].content").value("first"))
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
            readPaged(client, project.getId(), q)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
    }

    @Test
    void hugeSizeIsClampedAndStillOk() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        readPaged(client, project.getId(), "size=100000")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void blankMessageReturns400() throws Exception {
        send(client, project.getId(), "   ")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        read(client, project.getId()).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void messageOver2000CharsReturns400() throws Exception {
        send(client, project.getId(), "x".repeat(2001))
                .andExpect(status().isBadRequest())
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

        conversations(client)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].projectId").value(project.getId()))
                .andExpect(jsonPath("$[0].projectTitle").value("Test project"))
                .andExpect(jsonPath("$[0].counterpartUsername").value(freelancer.getUsername()));
        conversations(otherClient).andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void freelancerSeesAssignedProject() throws Exception {
        conversations(freelancer)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].projectId").value(project.getId()))
                .andExpect(jsonPath("$[0].counterpartUsername").value(client.getUsername()));
        conversations(rejectedFreelancer).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void conversationShowsLastMessage() throws Exception {
        send(client, project.getId(), "first").andExpect(status().isOk());
        send(freelancer, project.getId(), "latest").andExpect(status().isOk());

        conversations(client)
                .andExpect(jsonPath("$[0].lastMessage").value("latest"))
                .andExpect(jsonPath("$[0].lastMessageAt")
                        .value(org.hamcrest.Matchers.matchesPattern(".*(Z|[+-]\\d\\d:\\d\\d)$")));
    }

    @Test
    void projectWithoutMessagesStillListedWithNulls() throws Exception {
        conversations(client)
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].lastMessage").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$[0].lastMessageAt").value(org.hamcrest.Matchers.nullValue()));
    }

    @Test
    void conversationsAreOrderedByLastMessageDescAndEmptyOnesLast() throws Exception {
        Project second = inProgress(client, freelancer);
        Project silent = inProgress(client, freelancer);
        send(client, project.getId(), "older").andExpect(status().isOk());
        send(client, second.getId(), "newer").andExpect(status().isOk());

        conversations(client)
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].projectId").value(second.getId()))
                .andExpect(jsonPath("$[1].projectId").value(project.getId()))
                .andExpect(jsonPath("$[2].projectId").value(silent.getId()));
    }

    @Test
    void completedProjectConversationIsListed() throws Exception {
        project.setProjectStatus(ProjectStatus.COMPLETED);
        projects.save(project);
        conversations(client)
                .andExpect(jsonPath("$.length()").value(1))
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
        mvc.perform(post("/api/chat/" + project.getId() + "/read")
                        .header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updated").value(1));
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

        notificationsOf(freelancer)
                .andExpect(jsonPath("$.length()").value(2))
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
        notificationsOf(freelancer)
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].read").value(false));
    }

    // ---- conversations with applicants, before anyone is hired ----

    private Application apply(Project p, User applicant) {
        Application a = new Application();
        a.setProject(p);
        a.setFreelancer(applicant);
        a.setCover_letter("Hello");
        a.setCreated_at(LocalDateTime.now());
        a.setApplicationStatus(ApplicationStatus.WAITING);
        return applications.save(a);
    }

    /** A project open for applications with two waiting candidates. */
    private record Open(Project project, User first, User second, Application firstApp, Application secondApp) {}

    private Open openProject() {
        Project p = createProject(client, ProjectStatus.APPROVED);
        User a = createUser("candidate-a", Role.FREELANCER, true);
        User b = createUser("candidate-b", Role.FREELANCER, true);
        return new Open(p, a, b, apply(p, a), apply(p, b));
    }

    private static String with(User candidate) {
        return candidate == null ? "" : "?freelancer=" + candidate.getUsername();
    }

    private ResultActions readThread(User u, Project p, User candidate) throws Exception {
        return mvc.perform(get("/api/chat/" + p.getId() + "/messages" + with(candidate))
                .header("Authorization", bearer(tokenFor(u))));
    }

    private ResultActions sendThread(User u, Project p, User candidate, String content) throws Exception {
        return mvc.perform(post("/api/chat/" + p.getId() + "/send" + with(candidate))
                .header("Authorization", bearer(tokenFor(u)))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\":\"" + content + "\"}"));
    }

    private ResultActions markThread(User u, Project p, User candidate) throws Exception {
        return mvc.perform(post("/api/chat/" + p.getId() + "/read" + with(candidate))
                .header("Authorization", bearer(tokenFor(u))));
    }

    private ResultActions thread(User u, Project p, User candidate) throws Exception {
        return mvc.perform(get("/api/chat/" + p.getId() + "/conversation" + with(candidate))
                .header("Authorization", bearer(tokenFor(u))));
    }

    private void decide(Application a, ApplicationStatus decision) {
        a.setApplicationStatus(decision);
        applications.save(a);
    }

    private void unavailable(ResultActions result) throws Exception {
        result.andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("CHAT_UNAVAILABLE"));
    }

    @Test
    void theClientStartsAConversationAndTheCandidateReplies() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), o.first(), "hello").andExpect(status().isOk());
        sendThread(o.first(), o.project(), null, "hi back").andExpect(status().isOk());
        readThread(client, o.project(), o.first())
                .andExpect(jsonPath("$.length()").value(2));
        readThread(o.first(), o.project(), o.first())
                .andExpect(jsonPath("$.length()").value(2));
        readThread(o.first(), o.project(), null)
                .andExpect(jsonPath("$[1].content").value("hi back"));
    }

    @Test
    void aCandidateCannotWriteFirst() throws Exception {
        Open o = openProject();
        unavailable(sendThread(o.first(), o.project(), null, "me first"));
        readThread(client, o.project(), o.first())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void aCandidateWithoutMessagesHasNoConversation() throws Exception {
        Open o = openProject();
        readThread(o.first(), o.project(), null).andExpect(status().isForbidden());
        markThread(o.first(), o.project(), null).andExpect(status().isForbidden());
        thread(o.first(), o.project(), null).andExpect(status().isForbidden());
        conversations(o.first()).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void anotherCandidateCannotTouchTheConversation() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), o.first(), "private").andExpect(status().isOk());
        readThread(o.second(), o.project(), o.first()).andExpect(status().isForbidden());
        sendThread(o.second(), o.project(), o.first(), "intruder").andExpect(status().isForbidden());
        markThread(o.second(), o.project(), o.first()).andExpect(status().isForbidden());
        thread(o.second(), o.project(), o.first()).andExpect(status().isForbidden());
        readThread(client, o.project(), o.first())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].readAt").doesNotExist());
    }

    @Test
    void theClientCannotChatWithSomeoneWhoDidNotApply() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), rejectedFreelancer, "hi").andExpect(status().isForbidden());
        readThread(client, o.project(), rejectedFreelancer).andExpect(status().isForbidden());
        mvc.perform(get("/api/chat/" + o.project().getId() + "/messages?freelancer=nobody")
                        .header("Authorization", bearer(tokenFor(client))))
                .andExpect(status().isForbidden());
    }

    @Test
    void adminsAndOtherClientsCannotOpenACandidateConversation() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), o.first(), "private").andExpect(status().isOk());
        for (User outsider : new User[] {admin, otherClient}) {
            readThread(outsider, o.project(), o.first()).andExpect(status().isForbidden());
            sendThread(outsider, o.project(), o.first(), "x").andExpect(status().isForbidden());
            markThread(outsider, o.project(), o.first()).andExpect(status().isForbidden());
        }
    }

    @Test
    void afterRejectionBothSidesCanOnlyRead() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), o.first(), "hello").andExpect(status().isOk());
        decide(o.firstApp(), ApplicationStatus.REJECTED);

        unavailable(sendThread(client, o.project(), o.first(), "again"));
        unavailable(sendThread(o.first(), o.project(), null, "why"));
        readThread(client, o.project(), o.first())
                .andExpect(jsonPath("$.length()").value(1));
        readThread(o.first(), o.project(), null)
                .andExpect(jsonPath("$.length()").value(1));
        thread(o.first(), o.project(), null)
                .andExpect(jsonPath("$.canSend").value(false))
                .andExpect(jsonPath("$.sendBlock").value("APPLICATION_REJECTED"));
    }

    @Test
    void hiringSomeoneElseMakesTheOtherConversationsReadOnlyAndKeepsTheHiredHistory() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), o.first(), "to first").andExpect(status().isOk());
        sendThread(client, o.project(), o.second(), "to second").andExpect(status().isOk());

        mvc.perform(put("/api/application/" + o.firstApp().getId() + "/approve")
                        .header("Authorization", bearer(tokenFor(client))))
                .andExpect(status().isOk());

        sendThread(o.first(), o.project(), null, "thanks").andExpect(status().isOk());
        // Without the parameter the client means the assigned freelancer, as before.
        readThread(client, o.project(), null)
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].content").value("to first"));
        unavailable(sendThread(client, o.project(), o.second(), "more"));
        unavailable(sendThread(o.second(), o.project(), null, "please"));
        readThread(o.second(), o.project(), null)
                .andExpect(jsonPath("$.length()").value(1));
        readThread(o.second(), o.project(), o.first()).andExpect(status().isForbidden());
    }

    @Test
    void aRejectedApplicantWithoutMessagesStaysOutside() throws Exception {
        Open o = openProject();
        decide(o.firstApp(), ApplicationStatus.REJECTED);
        readThread(o.first(), o.project(), null).andExpect(status().isForbidden());
        sendThread(o.first(), o.project(), null, "x").andExpect(status().isForbidden());
        markThread(o.first(), o.project(), null).andExpect(status().isForbidden());
        unavailable(sendThread(client, o.project(), o.first(), "x"));
        conversations(client).andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void anExpiredProjectIsReadOnly() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), o.first(), "hello").andExpect(status().isOk());
        Project p = projects.findById(o.project().getId()).orElseThrow();
        p.setProjectStatus(ProjectStatus.EXPIRED);
        projects.save(p);

        unavailable(sendThread(client, p, o.first(), "late"));
        unavailable(sendThread(o.first(), p, null, "late"));
        unavailable(sendThread(o.second(), p, null, "late"));
        readThread(o.first(), p, null).andExpect(jsonPath("$.length()").value(1));
        thread(client, p, o.first()).andExpect(jsonPath("$.sendBlock").value("PROJECT_CLOSED"));
    }

    @Test
    void theSingleConversationDescribesAnEmptyThread() throws Exception {
        Open o = openProject();
        thread(client, o.project(), o.first())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.freelancerUsername").value(o.first().getUsername()))
                .andExpect(jsonPath("$.counterpartUsername").value(o.first().getUsername()))
                .andExpect(jsonPath("$.canSend").value(true))
                .andExpect(jsonPath("$.sendBlock").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.lastMessage").value(org.hamcrest.Matchers.nullValue()));
        thread(client, o.project(), null).andExpect(status().isNotFound());
        markThread(client, o.project(), null).andExpect(jsonPath("$.updated").value(0));
    }

    @Test
    void theInboxHasOneRowPerFreelancer() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), o.first(), "one").andExpect(status().isOk());
        sendThread(client, o.project(), o.second(), "two").andExpect(status().isOk());

        conversations(client)
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].freelancerUsername").value(o.second().getUsername()))
                .andExpect(jsonPath("$[1].freelancerUsername").value(o.first().getUsername()))
                .andExpect(jsonPath("$[2].freelancerUsername").value(freelancer.getUsername()));
        conversations(o.first())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].freelancerUsername").value(o.first().getUsername()))
                .andExpect(jsonPath("$[0].counterpartUsername").value(client.getUsername()))
                .andExpect(jsonPath("$[0].unreadCount").value(1))
                .andExpect(jsonPath("$[0].canSend").value(true));
    }

    @Test
    void readingOneConversationLeavesTheOtherUnreadAndNotified() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), o.first(), "q1").andExpect(status().isOk());
        sendThread(client, o.project(), o.second(), "q2").andExpect(status().isOk());
        sendThread(o.first(), o.project(), null, "a1").andExpect(status().isOk());
        sendThread(o.second(), o.project(), null, "a2").andExpect(status().isOk());
        notificationsOf(client)
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].params.freelancer").value(o.second().getUsername()))
                .andExpect(jsonPath("$[1].params.freelancer").value(o.first().getUsername()));

        markThread(client, o.project(), o.first())
                .andExpect(jsonPath("$.updated").value(1));

        conversations(client)
                .andExpect(jsonPath("$[0].unreadCount").value(1))
                .andExpect(jsonPath("$[1].unreadCount").value(0));
        // The candidates' own unread messages are not the client's to clear.
        conversations(o.second()).andExpect(jsonPath("$[0].unreadCount").value(1));
        notificationsOf(client)
                .andExpect(jsonPath("$[?(@.params.freelancer=='" + o.first().getUsername() + "')].read")
                        .value(true))
                .andExpect(jsonPath("$[?(@.params.freelancer=='" + o.second().getUsername() + "')].read")
                        .value(false));
    }

    @Test
    void aProjectWithACandidateConversationCannotBeDeleted() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), o.first(), "hello").andExpect(status().isOk());
        mvc.perform(delete("/api/project/" + o.project().getId()).header("Authorization", bearer(tokenFor(client))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_WRONG_STATE"));
    }

    @Test
    void deletingACandidateWithMessagesIsRefusedNotAServerError() throws Exception {
        Open o = openProject();
        sendThread(client, o.project(), o.first(), "hello").andExpect(status().isOk());
        mvc.perform(delete("/api/user/" + o.first().getId()).header("Authorization", bearer(tokenFor(admin))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USER_IN_USE"));
    }
}
