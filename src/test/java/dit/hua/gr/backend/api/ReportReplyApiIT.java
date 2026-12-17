package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Notification;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.NotificationRepository;
import dit.hua.gr.backend.repository.ReportRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** The reply an admin writes for the reporter, and the page where only the reporter reads it. */
class ReportReplyApiIT extends ApiTestBase {

    private static final String INTERNAL = "internal-note-do-not-show";
    private static final String REPLY = "Εξετάσαμε την αναφορά σου και ενημερώσαμε τον πελάτη.";

    @Autowired
    NotificationRepository notifications;

    @Autowired
    ReportRepository reports;

    @Autowired
    JdbcTemplate jdbc;

    User admin, client, freelancer, outsiderClient, outsiderFreelancer;
    Project project;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
        outsiderClient = createUser("outsiderc", Role.CLIENT, true);
        outsiderFreelancer = createUser("outsiderf", Role.FREELANCER, true);
        project = createProject(client, ProjectStatus.IN_PROGRESS);
        project.setFreelancer(freelancer);
        project = projects.save(project);
    }

    private ResultActions send(User u, MockHttpServletRequestBuilder b, String body) throws Exception {
        if (u != null) {
            b = b.header("Authorization", bearer(tokenFor(u)));
        }
        if (body != null) {
            b = b.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(b);
    }

    private int file(User reporter) throws Exception {
        String body = send(
                        reporter,
                        post("/api/report"),
                        "{\"projectId\":" + project.getId() + ",\"reason\":\"Δεν παραδόθηκε\"}")
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return json.readTree(body).get("id").asInt();
    }

    private ResultActions decide(int id, String status, String adminResponse, String reply) throws Exception {
        StringBuilder body = new StringBuilder("{\"status\":\"" + status + "\"");
        if (adminResponse != null) {
            body.append(",\"adminResponse\":\"").append(adminResponse).append('"');
        }
        if (reply != null) {
            body.append(",\"reporterReply\":\"").append(reply).append('"');
        }
        return send(admin, put("/api/report/" + id), body.append('}').toString());
    }

    private List<Notification> notificationsOf(User u, NotificationType type) {
        return notifications.findByUserOrderByTimestampDesc(u).stream()
                .filter(n -> n.getType() == type)
                .toList();
    }

    @Test
    void reporterSeesOnlyTheirOwnReportsAndNothingInternal() throws Exception {
        int mine = file(client);
        file(freelancer);
        decide(mine, "IN_REVIEW", INTERNAL, REPLY).andExpect(status().isOk());

        send(client, get("/api/report/mine"), null)
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", containsString("no-store")))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(mine))
                .andExpect(jsonPath("$[0].reporterReply").value(REPLY))
                .andExpect(jsonPath("$[0].reporterReplyAt").exists())
                .andExpect(jsonPath("$[0].reporterReplyUpdatedAt").doesNotExist())
                .andExpect(jsonPath("$[0].adminResponse").doesNotExist())
                .andExpect(jsonPath("$[0].reportedUser").doesNotExist())
                .andExpect(jsonPath("$[0].reporterUsername").doesNotExist())
                .andExpect(jsonPath("$[0].conversationFreelancer").doesNotExist())
                .andExpect(content().string(not(containsString(INTERNAL))))
                .andExpect(content().string(not(containsString(freelancer.getUsername()))))
                .andExpect(content().string(not(containsString("password"))));
    }

    @Test
    void otherUsersGetAnEmptyListAdminIsRefusedAnonymousIsUnauthenticated() throws Exception {
        file(client);
        for (User other : new User[] {outsiderClient, outsiderFreelancer}) {
            send(other, get("/api/report/mine"), null)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(0));
        }
        send(admin, get("/api/report/mine"), null).andExpect(status().isForbidden());
        send(null, get("/api/report/mine"), null).andExpect(status().isUnauthorized());
    }

    @Test
    void anOldInternalNoteIsNeverShownAsAReply() throws Exception {
        int id = file(client);
        decide(id, "IN_REVIEW", INTERNAL, null).andExpect(status().isOk());

        send(client, get("/api/report/mine"), null)
                .andExpect(jsonPath("$[0].reporterReply").doesNotExist())
                .andExpect(jsonPath("$[0].reporterReplyAt").doesNotExist())
                .andExpect(content().string(not(containsString(INTERNAL))));
        // the admin view keeps both, separately
        send(admin, get("/api/report"), null)
                .andExpect(jsonPath("$[?(@.id == " + id + ")].adminResponse").value(INTERNAL));
        assertThat(reports.findById(id).orElseThrow().getReporterReply()).isNull();
    }

    @Test
    void creatingAReportAnswersWithTheReporterViewOnly() throws Exception {
        send(client, post("/api/report"), "{\"projectId\":" + project.getId() + ",\"reason\":\"x\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.adminResponse").doesNotExist())
                .andExpect(jsonPath("$.reporterUsername").doesNotExist())
                .andExpect(jsonPath("$.reason").value("x"));
    }

    @Test
    void aStatusLeftOutStaysAsItIs() throws Exception {
        int id = file(client);
        decide(id, "IN_REVIEW", null, null).andExpect(status().isOk());

        send(admin, put("/api/report/" + id), "{\"adminResponse\":\"" + INTERNAL + "\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_REVIEW"))
                .andExpect(jsonPath("$.adminResponse").value(INTERNAL));
        assertThat(notificationsOf(client, NotificationType.REPORT_STATUS_CHANGED))
                .hasSize(1);
    }

    @Test
    void aReplyWrittenOverOneThatHasChangedSinceIsRefused() throws Exception {
        int id = file(client);
        decide(id, "IN_REVIEW", null, "Newer").andExpect(status().isOk());

        for (String seen : new String[] {"", "Older"}) {
            send(
                            admin,
                            put("/api/report/" + id),
                            "{\"adminResponse\":\"note\",\"reporterReply\":\"Mine\"," + "\"previousReply\":\"" + seen
                                    + "\"}")
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("REPLY_CONFLICT"));
        }
        var untouched = reports.findById(id).orElseThrow();
        assertThat(untouched.getReporterReply()).isEqualTo("Newer");
        assertThat(untouched.getAdminResponse()).isNull();
        assertThat(notificationsOf(client, NotificationType.REPORT_REPLY_UPDATED))
                .isEmpty();

        send(admin, put("/api/report/" + id), "{\"reporterReply\":\"Mine\",\"previousReply\":\"Newer\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reporterReply").value("Mine"));
        // sending what is already stored is no conflict, whatever the sender had seen
        send(admin, put("/api/report/" + id), "{\"reporterReply\":\"Mine\",\"previousReply\":\"Older\"}")
                .andExpect(status().isOk());
    }

    @Test
    void closingWithoutAReplyIs422AndChangesNothing() throws Exception {
        int id = file(client);
        decide(id, "IN_REVIEW", "first note", null).andExpect(status().isOk());
        for (String closing : new String[] {"RESOLVED", "DISMISSED"}) {
            decide(id, closing, INTERNAL, null)
                    .andExpect(status().isUnprocessableEntity())
                    .andExpect(jsonPath("$.code").value("REPLY_REQUIRED"))
                    .andExpect(jsonPath("$.detail").value(containsString("reporter_reply")))
                    .andExpect(jsonPath("$.detail").value(containsString("admin screen")));
            decide(id, closing, null, "   ").andExpect(status().isUnprocessableEntity());
        }
        var report = reports.findById(id).orElseThrow();
        assertThat(report.getStatus().name()).isEqualTo("IN_REVIEW");
        assertThat(report.getAdminResponse()).isEqualTo("first note");
        assertThat(report.getReporterReply()).isNull();
        assertThat(notificationsOf(client, NotificationType.REPORT_STATUS_CHANGED))
                .hasSize(1); // IN_REVIEW only
    }

    @Test
    void firstReplyAndCorrectionsKeepTheFirstTimestampAndNotifyWithoutTheText() throws Exception {
        int id = file(client);
        decide(id, "RESOLVED", null, REPLY).andExpect(status().isOk());
        var first = reports.findById(id).orElseThrow();
        var at = first.getReporterReplyAt();
        assertThat(at).isNotNull();
        assertThat(first.getReporterReplyUpdatedAt()).isNull();

        // blank and identical: nothing moves, nobody is told
        decide(id, "RESOLVED", null, null).andExpect(status().isOk());
        decide(id, "RESOLVED", null, "  ").andExpect(status().isOk());
        decide(id, "RESOLVED", null, REPLY).andExpect(status().isOk());
        var same = reports.findById(id).orElseThrow();
        assertThat(same.getReporterReplyAt()).isEqualTo(at);
        assertThat(same.getReporterReplyUpdatedAt()).isNull();

        // a real correction after closing: status stays closed, only the update time appears
        decide(id, "RESOLVED", null, REPLY + " Διόρθωση.").andExpect(status().isOk());
        var corrected = reports.findById(id).orElseThrow();
        assertThat(corrected.getReporterReplyAt()).isEqualTo(at);
        assertThat(corrected.getReporterReplyUpdatedAt()).isNotNull();
        assertThat(corrected.getStatus().name()).isEqualTo("RESOLVED");

        send(client, get("/api/report/mine"), null)
                .andExpect(jsonPath("$[0].reporterReply").value(REPLY + " Διόρθωση."))
                .andExpect(jsonPath("$[0].reporterReplyUpdatedAt").exists());

        assertThat(notificationsOf(client, NotificationType.REPORT_REPLY_ADDED)).hasSize(1);
        assertThat(notificationsOf(client, NotificationType.REPORT_REPLY_UPDATED))
                .hasSize(1);
        assertThat(notificationsOf(client, NotificationType.REPORT_STATUS_CHANGED))
                .hasSize(1);
        for (Notification n : notifications.findByUserOrderByTimestampDesc(client)) {
            assertThat(n.getParams()).doesNotContain("Εξετάσαμε").doesNotContain("Διόρθωση");
        }
    }

    @Test
    void anInternalNoteChangeAloneNotifiesNobody() throws Exception {
        int id = file(client);
        decide(id, "IN_REVIEW", "a", null).andExpect(status().isOk());
        decide(id, "IN_REVIEW", "b", null).andExpect(status().isOk());
        assertThat(notificationsOf(client, NotificationType.REPORT_STATUS_CHANGED))
                .hasSize(1);
        assertThat(notificationsOf(client, NotificationType.REPORT_REPLY_ADDED)).isEmpty();
    }

    @Test
    void theReplyIsAtMost2000Characters() throws Exception {
        int id = file(client);
        decide(id, "RESOLVED", null, "α".repeat(2000)).andExpect(status().isOk());
        decide(id, "RESOLVED", null, "α".repeat(2001))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    void twoAdminsAnsweringAtTheSameTimeBothGet200AndTheFirstReplyTimeStaysTheFirst() throws Exception {
        int id = file(client);
        var start = new java.util.concurrent.CountDownLatch(1);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var results = new java.util.ArrayList<java.util.concurrent.Future<Integer>>();
            for (String text : new String[] {"Απάντηση Α", "Απάντηση Β"}) {
                results.add(pool.submit(() -> {
                    start.await();
                    return decide(id, "RESOLVED", null, text)
                            .andReturn()
                            .getResponse()
                            .getStatus();
                }));
            }
            start.countDown();
            for (var r : results) {
                assertThat(r.get(30, java.util.concurrent.TimeUnit.SECONDS)).isEqualTo(200);
            }
        } finally {
            pool.shutdownNow();
        }

        var saved = reports.findById(id).orElseThrow();
        assertThat(saved.getReporterReply()).isIn("Απάντηση Α", "Απάντηση Β");
        assertThat(saved.getReporterReplyAt()).isNotNull();
        // the second decision saw the first one's reply, so it is a correction and not a second "first reply"
        assertThat(saved.getReporterReplyUpdatedAt()).isNotNull().isAfterOrEqualTo(saved.getReporterReplyAt());
        assertThat(notificationsOf(client, NotificationType.REPORT_REPLY_ADDED)).hasSize(1);
        assertThat(notificationsOf(client, NotificationType.REPORT_REPLY_UPDATED))
                .hasSize(1);
    }
}
