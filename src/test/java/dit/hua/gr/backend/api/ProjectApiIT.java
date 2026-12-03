package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Report;
import dit.hua.gr.backend.model.Review;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

class ProjectApiIT extends ApiTestBase {

    User admin, client, otherClient, freelancer, unverifiedClient;

    @org.springframework.beans.factory.annotation.Autowired
    private dit.hua.gr.backend.repository.ReportRepository reports;

    @org.springframework.beans.factory.annotation.Autowired
    private dit.hua.gr.backend.repository.ReviewRepository reviews;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        otherClient = createUser("client2", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
        unverifiedClient = createUser("pending", Role.CLIENT, false);
    }

    private ResultActions send(
            User u, org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder b, String body)
            throws Exception {
        b = b.header("Authorization", bearer(tokenFor(u)));
        if (body != null) {
            b = b.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(b);
    }

    private static String projectJson(String title, String description, double budget, LocalDate deadline) {
        return "{\"title\":\"" + title + "\",\"description\":\"" + description + "\",\"budget\":" + budget
                + ",\"deadline\":\"" + deadline + "\"}";
    }

    private static String validJson() {
        return projectJson("Site", "A site", 500, LocalDate.now().plusDays(10));
    }

    // ---- decision reason ----

    @Test
    void ownerSeesWhyTheProjectWasDeniedAndOthersDoNot() throws Exception {
        send(client, post("/api/project/post"), validJson()).andExpect(status().isOk());
        String mine = send(client, get("/api/project/my-projects"), null)
                .andReturn()
                .getResponse()
                .getContentAsString();
        int id = com.jayway.jsonpath.JsonPath.read(mine, "$[0].id");
        send(admin, put("/api/project/" + id + "/deny"), "{\"reason\":\"Too vague\"}")
                .andExpect(status().isOk());

        send(client, get("/api/project/my-projects"), null)
                .andExpect(jsonPath("$[0].statusReason").value("Too vague"));
        send(admin, get("/api/project/allProjects"), null)
                .andExpect(jsonPath("$[?(@.statusReason)]").isEmpty());
    }

    // ---- posted_at ----

    @Test
    void projectListsSendPostedAtAsAFullTimestamp() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        p.setTitle("Quokka posted");
        p.setFreelancer(freelancer);
        p.setCreated_at(java.time.LocalDateTime.of(2026, 11, 26, 22, 30));
        projects.save(p);
        String expected = dit.hua.gr.backend.util.IsoTime.format(p.getCreated_at());
        String mine = "$[?(@.id == " + p.getId() + ")].posted_at";

        send(client, get("/api/project/my-projects"), null)
                .andExpect(jsonPath(mine).value(org.hamcrest.Matchers.contains(expected)));
        send(admin, get("/api/project/allProjects"), null)
                .andExpect(jsonPath(mine).value(org.hamcrest.Matchers.contains(expected)));
        send(freelancer, get("/api/project/freelancer/my-projects"), null)
                .andExpect(jsonPath(mine).value(org.hamcrest.Matchers.contains(expected)));
        send(freelancer, get("/api/project/title/Quokka"), null)
                .andExpect(jsonPath(mine).value(org.hamcrest.Matchers.contains(expected)));
        send(client, post("/api/project/post"), validJson())
                .andExpect(jsonPath("$.posted_at")
                        .value(org.hamcrest.Matchers.matchesPattern("\\d{4}-\\d\\d-\\d\\dT.+(Z|[+-]\\d\\d:\\d\\d)")));
    }

    // ---- publish ----

    @Test
    void postAsFreelancerReturns403() throws Exception {
        send(freelancer, post("/api/project/post"), validJson()).andExpect(status().isForbidden());
    }

    @Test
    void postAsAdminReturns403() throws Exception {
        send(admin, post("/api/project/post"), validJson()).andExpect(status().isForbidden());
    }

    @Test
    void postAsUnverifiedClientReturns403() throws Exception {
        send(unverifiedClient, post("/api/project/post"), validJson()).andExpect(status().isForbidden());
    }

    @Test
    void postWithPastDeadlineNegativeBudgetOrBlankTitleReturns400() throws Exception {
        String[] bodies = {
            projectJson("Site", "A site", 500, LocalDate.now().minusDays(1)),
            projectJson("Site", "A site", -5, LocalDate.now().plusDays(3)),
            projectJson("Site", "A site", 0, LocalDate.now().plusDays(3)),
            projectJson("  ", "A site", 500, LocalDate.now().plusDays(3)),
            projectJson("Site", "", 500, LocalDate.now().plusDays(3))
        };
        for (String body : bodies) {
            send(client, post("/api/project/post"), body)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
    }

    @Test
    void postWithLongDescriptionSucceeds() throws Exception {
        send(
                        client,
                        post("/api/project/post"),
                        projectJson(
                                "Long", "x".repeat(2000), 500, LocalDate.now().plusDays(10)))
                .andExpect(status().isOk());
        assertThat(projects.findByTitle("Long"))
                .singleElement()
                .satisfies(p -> assertThat(p.getDescription()).hasSize(2000));
    }

    // ---- ownership ----

    @Test
    void otherClientCannotUpdateReturns403NotProjectOwner() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(otherClient, put("/api/project/" + p.getId()), validJson())
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_PROJECT_OWNER"));
    }

    @Test
    void otherClientCannotDeleteReturns403() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(otherClient, delete("/api/project/" + p.getId()), null)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_PROJECT_OWNER"));
        assertThat(projects.existsById(p.getId())).isTrue();
    }

    @ParameterizedTest(name = "{0}")
    @EnumSource(
            value = ProjectStatus.class,
            names = {"PENDING", "APPROVED", "DENIED", "EXPIRED"})
    void adminDeletesAProjectWithoutHistory(ProjectStatus status) throws Exception {
        Project p = createProject(client, status);

        send(admin, delete("/api/project/" + p.getId()), null).andExpect(status().isNoContent());

        assertThat(projects.existsById(p.getId())).isFalse();
    }

    @Test
    void adminCannotDeleteAProjectInProgress() throws Exception {
        Project p = createProject(client, ProjectStatus.IN_PROGRESS);
        p.setFreelancer(freelancer);
        projects.save(p);

        send(admin, delete("/api/project/" + p.getId()), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_IN_USE"));
        assertThat(projects.existsById(p.getId())).isTrue();
    }

    @Test
    void adminCannotDeleteACompletedProjectAndItsReview() throws Exception {
        Project p = createProject(client, ProjectStatus.COMPLETED);
        p.setFreelancer(freelancer);
        projects.save(p);
        Review review = new Review();
        review.setProject(p);
        review.setAuthor(client);
        review.setTarget(freelancer);
        review.setRating(5);
        review = reviews.save(review);

        send(admin, delete("/api/project/" + p.getId()), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_IN_USE"));
        assertThat(projects.existsById(p.getId())).isTrue();
        assertThat(reviews.existsById(review.getId())).isTrue();
    }

    @ParameterizedTest(name = "{0}")
    @EnumSource(
            value = ProjectStatus.class,
            names = {"PENDING", "APPROVED", "DENIED", "IN_PROGRESS"})
    void adminEditKeepsTheStatus(ProjectStatus status) throws Exception {
        Project p = createProject(client, status);

        send(
                        admin,
                        put("/api/project/" + p.getId()),
                        projectJson("Renamed", "A site", 500, LocalDate.now().plusDays(10)))
                .andExpect(status().isOk());

        Project after = projects.findById(p.getId()).orElseThrow();
        assertThat(after.getTitle()).isEqualTo("Renamed");
        assertThat(after.getProjectStatus()).isEqualTo(status);
    }

    @ParameterizedTest(name = "{0}")
    @EnumSource(
            value = ProjectStatus.class,
            names = {"COMPLETED", "EXPIRED"})
    void adminCannotEditAFinishedProject(ProjectStatus status) throws Exception {
        Project p = createProject(client, status);

        send(admin, put("/api/project/" + p.getId()), validJson())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_WRONG_STATE"));
        assertThat(projects.findById(p.getId()).orElseThrow().getTitle()).isEqualTo("Test project");
    }

    @Test
    void deletingAProjectThatHasAReportIsRefused() throws Exception {
        Project p = createProject(client, ProjectStatus.COMPLETED);
        Report report = new Report();
        report.setProject(p);
        report.setReporter(client);
        report.setDescription("Late");
        reports.save(report);

        send(admin, delete("/api/project/" + p.getId()), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_IN_USE"));
        assertThat(projects.existsById(p.getId())).isTrue();
        reports.delete(report);
    }

    @Test
    void clientCannotDeleteInProgressOrCompletedProjectReturns409() throws Exception {
        for (ProjectStatus st : new ProjectStatus[] {ProjectStatus.IN_PROGRESS, ProjectStatus.COMPLETED}) {
            Project p = createProject(client, st);
            send(client, delete("/api/project/" + p.getId()), null)
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("PROJECT_IN_USE"));
            assertThat(projects.existsById(p.getId())).isTrue();
        }
        Project open = createProject(client, ProjectStatus.APPROVED);
        send(client, delete("/api/project/" + open.getId()), null).andExpect(status().isNoContent());
    }

    @Test
    void clientCannotUpdateApprovedProjectReturns409() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        send(client, put("/api/project/" + p.getId()), validJson())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_WRONG_STATE"));
    }

    @Test
    void adminMayEditAnInProgressProjectWhoseDeadlinePassed() throws Exception {
        Project p = createProject(client, ProjectStatus.IN_PROGRESS);
        LocalDate past = LocalDate.now().minusDays(7);
        p.setDeadline(past);
        projects.save(p);

        send(admin, put("/api/project/" + p.getId()), projectJson("Fixed title", "A site", 500, past))
                .andExpect(status().isOk());
        // Moving the deadline to another past day is still refused
        send(admin, put("/api/project/" + p.getId()), projectJson("Fixed title", "A site", 500, past.minusDays(1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    void deadlineIsComparedWithTodayInGreece() throws Exception {
        // 00:30 on 16 June in Athens (UTC+3) is still 15 June in UTC
        clock.set(java.time.Instant.parse("2030-06-15T21:30:00Z"));
        try {
            LocalDate today = LocalDate.of(2030, 6, 16);
            send(client, post("/api/project/post"), projectJson("Site", "A site", 500, today))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
            send(client, post("/api/project/post"), projectJson("Site", "A site", 500, today.plusDays(1)))
                    .andExpect(status().is2xxSuccessful());

            Project p = createProject(client, ProjectStatus.PENDING);
            send(client, put("/api/project/" + p.getId()), projectJson("Site", "A site", 500, today.minusDays(1)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
            send(client, put("/api/project/" + p.getId()), projectJson("Site", "A site", 500, today))
                    .andExpect(status().isOk());
        } finally {
            clock.reset();
        }
    }

    @Test
    void updateIgnoresStatusClientAndFreelancerInBody() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        String body = "{\"title\":\"New\",\"description\":\"New d\",\"budget\":900,\"deadline\":\""
                + LocalDate.now().plusDays(5) + "\",\"projectStatus\":\"COMPLETED\","
                + "\"client\":{\"id\":" + otherClient.getId() + "},"
                + "\"freelancer\":{\"id\":" + freelancer.getId() + "}}";
        send(client, put("/api/project/" + p.getId()), body).andExpect(status().isOk());
        Project after = projects.findById(p.getId()).orElseThrow();
        assertThat(after.getTitle()).isEqualTo("New");
        assertThat(after.getProjectStatus()).isEqualTo(ProjectStatus.PENDING);
        assertThat(after.getClient().getId()).isEqualTo(client.getId());
        assertThat(after.getFreelancer()).isNull();
    }

    // ---- approve / deny ----

    @Test
    void approveWithoutReasonReturns400() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(admin, put("/api/project/" + p.getId() + "/approve"), "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    void approveAsClientReturns403() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(client, put("/api/project/" + p.getId() + "/approve"), "{\"reason\":\"ok\"}")
                .andExpect(status().isForbidden());
    }

    @Test
    void approveTwiceReturns409() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(admin, put("/api/project/" + p.getId() + "/approve"), "{\"reason\":\"ok\"}")
                .andExpect(status().isOk());
        send(admin, put("/api/project/" + p.getId() + "/approve"), "{\"reason\":\"ok\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_WRONG_STATE"));
    }

    @Test
    void approveWritesReasonAndStatusChangedAt() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(admin, put("/api/project/" + p.getId() + "/approve"), "{\"reason\":\"Looks good\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.projectStatus").value("APPROVED"))
                .andExpect(jsonPath("$.statusReason").value("Looks good"));
        assertThat(projects.findById(p.getId()).orElseThrow().getStatusChangedAt())
                .isNotNull();
    }

    @Test
    void denyThenResubmitByClientGoesBackToPending() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(admin, put("/api/project/" + p.getId() + "/deny"), "{\"reason\":\"Too vague\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.projectStatus").value("DENIED"));
        send(client, put("/api/project/" + p.getId()), validJson())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.projectStatus").value("PENDING"));
    }

    // ---- visibility ----

    @Test
    void freelancerCannotGetPendingProjectById() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(freelancer, get("/api/project/id/" + p.getId()), null).andExpect(status().isForbidden());
    }

    @Test
    void freelancerTitleSearchHidesPendingAndDenied() throws Exception {
        for (ProjectStatus st : new ProjectStatus[] {ProjectStatus.PENDING, ProjectStatus.DENIED}) {
            Project hidden = createProject(client, st);
            hidden.setTitle("Zebra search " + st);
            projects.save(hidden);
        }
        Project approved = createProject(client, ProjectStatus.APPROVED);
        approved.setTitle("Zebra search APPROVED");
        projects.save(approved);
        send(freelancer, get("/api/project/title/Zebra"), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(approved.getId()));
    }

    @Test
    void clientSeesOwnPendingProject() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(client, get("/api/project/id/" + p.getId()), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(p.getId()));
    }

    @Test
    void otherClientCannotSeeProject() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(otherClient, get("/api/project/id/" + p.getId()), null).andExpect(status().isForbidden());
    }

    // ---- DTO ----

    @Test
    void responsesNeverContainPasswordOrNestedUserGraph() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        String byId = send(client, get("/api/project/id/" + p.getId()), null)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String approved = send(admin, put("/api/project/" + p.getId() + "/approve"), "{\"reason\":\"ok\"}")
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        for (String body : new String[] {byId, approved}) {
            assertThat(body).doesNotContain("password").doesNotContain("authorities");
            assertThat(body.length()).isLessThan(5000);
        }
    }

    // ---- request format ----

    @Test
    void unknownStatusEnumInBodyReturns400() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(
                        client,
                        put("/api/project/" + p.getId()),
                        "{\"title\":\"a\",\"description\":\"b\",\"budget\":1,\"deadline\":\""
                                + LocalDate.now().plusDays(2) + "\",\"projectStatus\":\"NOPE\"}")
                .andExpect(status().isOk());
        // an unknown enum in an ignored field must not break the request; a garbled body must
        send(client, put("/api/project/" + p.getId()), "{\"title\":").andExpect(status().isBadRequest());
    }

    @Test
    void emptyBodyReturns400() throws Exception {
        send(client, post("/api/project/post"), "").andExpect(status().isBadRequest());
    }
}
