package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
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
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;

/** An admin reads, never writes, the one conversation an open report is about. */
@ExtendWith(OutputCaptureExtension.class)
class ReportChatApiIT extends ApiTestBase {

    @Autowired
    ApplicationRepository applications;

    @Autowired
    JdbcTemplate jdbc;

    User admin, client, freelancer;
    Project project;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
        project = inProgress();
    }

    private Project inProgress() {
        Project p = createProject(client, ProjectStatus.IN_PROGRESS);
        p.setFreelancer(freelancer);
        return projects.save(p);
    }

    private void say(User u, Project p, String content) throws Exception {
        mvc.perform(post("/api/chat/" + p.getId() + "/send")
                        .header("Authorization", bearer(tokenFor(u)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"" + content + "\"}"))
                .andExpect(status().isOk());
    }

    private int report(User reporter, Project p) throws Exception {
        String response = mvc.perform(post("/api/report")
                        .header("Authorization", bearer(tokenFor(reporter)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"projectId\":" + p.getId() + ",\"reason\":\"x\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return json.readTree(response).get("id").asInt();
    }

    private ResultActions setStatus(int reportId, String value) throws Exception {
        return mvc.perform(put("/api/report/" + reportId)
                        .header("Authorization", bearer(tokenFor(admin)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"" + value + "\",\"reporterReply\":\"Reply\"}"))
                .andExpect(status().isOk());
    }

    private ResultActions read(User u, int reportId, String query) throws Exception {
        return mvc.perform(
                get("/api/report/" + reportId + "/messages" + query).header("Authorization", bearer(tokenFor(u))));
    }

    private ResultActions listReports() throws Exception {
        return mvc.perform(get("/api/report").header("Authorization", bearer(tokenFor(admin))));
    }

    @ParameterizedTest
    @ValueSource(strings = {"PENDING", "IN_REVIEW"})
    void adminReadsTheWholeThreadOfAnOpenReport(String state) throws Exception {
        say(client, project, "before");
        int id = report(freelancer, project);
        say(freelancer, project, "after");
        setStatus(id, state);

        read(admin, id, "")
                .andExpect(status().isOk())
                .andExpect(header().string("X-Total-Count", "2"))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].content").value("before"))
                .andExpect(jsonPath("$[0].sender").value(client.getUsername()))
                .andExpect(jsonPath("$[1].content").value("after"));
        listReports()
                .andExpect(jsonPath("$[?(@.id == " + id + ")].conversationFreelancer")
                        .value(freelancer.getUsername()));
    }

    @ParameterizedTest
    @ValueSource(strings = {"RESOLVED", "DISMISSED"})
    void closedReportNoLongerOpensTheConversation(String state) throws Exception {
        say(client, project, "private");
        int id = report(client, project);
        setStatus(id, state).andExpect(jsonPath("$.chatFreelancer").doesNotExist());

        read(admin, id, "")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        listReports()
                .andExpect(jsonPath("$[?(@.id == " + id + ")].conversationFreelancer")
                        .value(contains(nullValue())));
    }

    @Test
    void reportWithoutConversationReturns404() throws Exception {
        int id = report(client, createProject(client, ProjectStatus.APPROVED));

        read(admin, id, "")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        listReports()
                .andExpect(jsonPath("$[?(@.id == " + id + ")].conversationFreelancer")
                        .value(contains(nullValue())));
    }

    @Test
    void unknownReportReturns404() throws Exception {
        read(admin, 999999, "").andExpect(status().isNotFound());
    }

    @Test
    void emptyConversationReturnsEmptyList() throws Exception {
        read(admin, report(client, project), "")
                .andExpect(status().isOk())
                .andExpect(header().string("X-Total-Count", "0"))
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void onlyAdminsMayReadThroughAReport() throws Exception {
        int id = report(freelancer, project);
        read(freelancer, id, "").andExpect(status().isForbidden());
        read(client, id, "").andExpect(status().isForbidden());
        mvc.perform(get("/api/report/" + id + "/messages")).andExpect(status().isUnauthorized());
    }

    @Test
    void pageZeroIsTheNewestAndOlderPagesFollow() throws Exception {
        say(client, project, "first");
        say(freelancer, project, "second");
        say(client, project, "third");
        int id = report(client, project);

        read(admin, id, "?size=2")
                .andExpect(header().string("X-Total-Count", "3"))
                .andExpect(jsonPath("$[0].content").value("second"))
                .andExpect(jsonPath("$[1].content").value("third"));
        read(admin, id, "?size=2&page=1")
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].content").value("first"));
        read(admin, id, "?size=100000").andExpect(jsonPath("$.length()").value(3));
        read(admin, id, "?size=0").andExpect(status().isBadRequest());
        read(admin, id, "?page=-1").andExpect(status().isBadRequest());
    }

    private ResultActions reportNaming(User reporter, String named) throws Exception {
        return mvc.perform(post("/api/report")
                .header("Authorization", bearer(tokenFor(reporter)))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"projectId\":" + project.getId() + ",\"reason\":\"x\",\"freelancer\":\"" + named + "\"}"));
    }

    private int idOf(ResultActions created) throws Exception {
        String body = created.andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return json.readTree(body).get("id").asInt();
    }

    private String reportedBy(User reporter) {
        return jdbc.queryForObject(
                "SELECT u.username FROM reports r JOIN users u ON u.id = r.reported_user_id WHERE r.reporter_id = ?",
                String.class,
                reporter.getId());
    }

    @Test
    void clientReportFromAnApplicantThreadOpensThatThread() throws Exception {
        User candidate = createUser("candidate", Role.FREELANCER, true);
        Application application = new Application();
        application.setProject(project);
        application.setFreelancer(candidate);
        application.setCover_letter("Hello");
        application.setCreated_at(LocalDateTime.now());
        application.setApplicationStatus(ApplicationStatus.WAITING);
        applications.save(application);
        // The client writes to a candidate while the project is still open, and assigns it afterwards.
        project.setProjectStatus(ProjectStatus.APPROVED);
        project.setFreelancer(null);
        project = projects.save(project);
        mvc.perform(post("/api/chat/" + project.getId() + "/send?freelancer=" + candidate.getUsername())
                        .header("Authorization", bearer(tokenFor(client)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"to the candidate\"}"))
                .andExpect(status().isOk());
        project.setProjectStatus(ProjectStatus.IN_PROGRESS);
        project.setFreelancer(freelancer);
        project = projects.save(project);
        say(freelancer, project, "from the assignee");

        read(admin, idOf(reportNaming(client, candidate.getUsername())), "")
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].content").value("to the candidate"));
        assertThat(reportedBy(client)).isEqualTo(candidate.getUsername());
    }

    @Test
    void freelancerReportIgnoresANamedFreelancer() throws Exception {
        User candidate = createUser("candidate", Role.FREELANCER, true);
        say(freelancer, project, "mine");

        read(admin, idOf(reportNaming(freelancer, candidate.getUsername())), "")
                .andExpect(jsonPath("$[0].content").value("mine"));
        assertThat(reportedBy(freelancer)).isEqualTo(client.getUsername());
    }

    @ParameterizedTest
    @ValueSource(strings = {"stranger", "nobody", "client"})
    void namingANonParticipantIsRejected(String named) throws Exception {
        User stranger = createUser("stranger", Role.FREELANCER, true);
        String username = switch (named) {
            case "stranger" -> stranger.getUsername();
            case "client" -> client.getUsername();
            default -> named;
        };

        reportNaming(client, username)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("The reported user must be another participant of the project"));
        assertThat(jdbc.queryForObject(
                        "SELECT COUNT(*) FROM reports WHERE reporter_id = ?", Integer.class, client.getId()))
                .isZero();
    }

    @Test
    void eachReportOpensOnlyItsOwnProjectsConversation() throws Exception {
        Project other = inProgress();
        say(freelancer, project, "here");
        say(freelancer, other, "elsewhere");

        read(admin, report(freelancer, project), "")
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].content").value("here"));
    }

    @Test
    void adminReadingLeavesUnreadMessagesUnread() throws Exception {
        say(client, project, "unseen");
        read(admin, report(client, project), "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].readAt").value(nullValue()));

        mvc.perform(get("/api/conversations").header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(jsonPath("$[0].unreadCount").value(1));
    }

    @Test
    void everySuccessfulReadIsLogged(CapturedOutput output) throws Exception {
        int id = report(client, project);
        read(admin, id, "?page=3").andExpect(status().isOk());

        assertThat(output)
                .contains("Admin " + admin.getUsername() + " read the conversation of report " + id + ", page 3");
    }
}
