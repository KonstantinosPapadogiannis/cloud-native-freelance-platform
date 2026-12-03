package dit.hua.gr.backend.api;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * One row per forbidden cell of the permission table: a role calling an endpoint on a project in a
 * given state must be rejected (401, 403 or 409), never answered with a 2xx.
 */
class PermissionMatrixIT extends ApiTestBase {

    @Autowired
    ApplicationRepository applications;

    private User admin, client, otherClient, freelancer, otherFreelancer;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        otherClient = createUser("client2", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
        otherFreelancer = createUser("freelancer2", Role.FREELANCER, true);
    }

    private static Arguments row(String actor, HttpMethod method, String path, ProjectStatus state, int expected) {
        return Arguments.of(actor, method, path, state, expected);
    }

    static Stream<Arguments> forbiddenCells() {
        HttpMethod G = HttpMethod.GET, P = HttpMethod.POST, U = HttpMethod.PUT, D = HttpMethod.DELETE;
        ProjectStatus PEND = ProjectStatus.PENDING,
                DEN = ProjectStatus.DENIED,
                APP = ProjectStatus.APPROVED,
                PROG = ProjectStatus.IN_PROGRESS,
                DONE = ProjectStatus.COMPLETED,
                EXP = ProjectStatus.EXPIRED;
        return Stream.of(
                // Anonymous callers
                row("anon", P, "/api/project/post", null, 401),
                row("anon", G, "/api/project/id/{p}", APP, 401),
                row("anon", U, "/api/project/{p}/approve", PEND, 401),
                row("anon", G, "/api/user/all", null, 401),
                row("anon", P, "/api/user", null, 401),
                row("anon", U, "/api/user/{u}", null, 401),
                row("anon", D, "/api/user/{u}", null, 401),
                row("anon", G, "/api/conversations", null, 401),
                row("anon", G, "/api/report", null, 401),
                row("anon", G, "/api/mail", null, 401),
                row("anon", U, "/api/application/{a}/approve", APP, 401),
                // Wrong role on role-gated endpoints
                row("freelancer", P, "/api/project/post", null, 403),
                row("admin", P, "/api/project/post", null, 403),
                row("client", G, "/api/user/all", null, 403),
                row("admin", G, "/api/conversations", null, 403),
                row("anon", G, "/api/me/notification-settings", null, 401),
                row("anon", U, "/api/me/notification-settings", null, 401),
                row("admin", G, "/api/me/notification-settings", null, 403),
                row("freelancer", G, "/api/user/all", null, 403),
                row("client", P, "/api/user", null, 403),
                row("client", U, "/api/user/{u}", null, 403),
                row("client", D, "/api/user/{u}", null, 403),
                row("freelancer", P, "/api/user", null, 403),
                row("freelancer", U, "/api/user/{u}", null, 403),
                row("freelancer", D, "/api/user/{u}", null, 403),
                row("client", G, "/api/report", null, 403),
                row("freelancer", G, "/api/mail", null, 403),
                row("client", G, "/api/mail", null, 403),
                row("client", U, "/api/project/{p}/approve", PEND, 403),
                row("client", U, "/api/project/{p}/deny", PEND, 403),
                row("freelancer", U, "/api/project/{p}/approve", PEND, 403),
                row("freelancer", U, "/api/project/{p}", PEND, 403),
                row("freelancer", D, "/api/project/{p}", PEND, 403),
                // Ownership
                row("otherClient", U, "/api/project/{p}", PEND, 403),
                row("otherClient", D, "/api/project/{p}", PEND, 403),
                row("otherClient", G, "/api/project/id/{p}", PEND, 403),
                row("otherClient", U, "/api/project/{p}/complete", PROG, 403),
                row("otherClient", U, "/api/application/{a}/approve", APP, 403),
                row("otherClient", U, "/api/application/{a}/reject", APP, 403),
                row("otherFreelancer", U, "/api/project/{p}/complete", PROG, 403),
                row("otherFreelancer", G, "/api/application/{a}/download-cv", APP, 403),
                row("otherClient", G, "/api/application/{a}/download-cv", APP, 403),
                row("admin", G, "/api/application/{a}/download-cv", APP, 403),
                row("otherFreelancer", G, "/api/project/id/{p}", PEND, 403),
                // Wrong project state
                row("client", U, "/api/project/{p}", APP, 409),
                row("client", U, "/api/project/{p}", PROG, 409),
                row("client", U, "/api/project/{p}", DONE, 409),
                row("admin", U, "/api/project/{p}/approve", APP, 409),
                row("admin", U, "/api/project/{p}/approve", DEN, 409),
                row("admin", U, "/api/project/{p}/approve", PROG, 409),
                row("admin", U, "/api/project/{p}/approve", DONE, 409),
                row("admin", U, "/api/project/{p}/approve", EXP, 409),
                row("admin", U, "/api/project/{p}/deny", DEN, 409),
                row("admin", U, "/api/project/{p}/deny", APP, 409),
                row("admin", U, "/api/project/{p}/deny", PROG, 409),
                row("admin", U, "/api/project/{p}/deny", DONE, 409),
                row("admin", U, "/api/project/{p}/deny", EXP, 409),
                row("client", U, "/api/project/{p}/complete", PEND, 409),
                row("client", U, "/api/project/{p}/complete", APP, 409),
                row("client", U, "/api/project/{p}/complete", DONE, 409),
                row("client", U, "/api/project/{p}/complete", EXP, 409),
                row("client", U, "/api/application/{a}/approve", PROG, 409),
                row("client", U, "/api/application/{a}/approve", DONE, 409),
                row("client", U, "/api/application/{a}/approve", EXP, 409),
                // Chat: one conversation per (project, freelancer); {f} is the applicant
                row("anon", G, "/api/chat/{p}/conversation?freelancer={f}", APP, 401),
                row("anon", P, "/api/chat/{p}/send?freelancer={f}", APP, 401),
                row("anon", G, "/api/chat/{p}/attachments/1?freelancer={f}", null, 401),
                row("admin", G, "/api/chat/{p}/attachments/1?freelancer={f}", APP, 403),
                row("otherClient", G, "/api/chat/{p}/attachments/1?freelancer={f}", APP, 403),
                row("otherFreelancer", G, "/api/chat/{p}/attachments/1?freelancer={f}", APP, 403),
                row("admin", G, "/api/chat/{p}/messages?freelancer={f}", APP, 403),
                row("admin", P, "/api/chat/{p}/send?freelancer={f}", APP, 403),
                row("admin", P, "/api/chat/{p}/read?freelancer={f}", APP, 403),
                row("admin", G, "/api/chat/{p}/conversation?freelancer={f}", APP, 403),
                row("otherClient", G, "/api/chat/{p}/messages?freelancer={f}", APP, 403),
                row("otherClient", P, "/api/chat/{p}/send?freelancer={f}", APP, 403),
                row("otherClient", P, "/api/chat/{p}/read?freelancer={f}", APP, 403),
                row("otherClient", G, "/api/chat/{p}/conversation?freelancer={f}", APP, 403),
                row("otherFreelancer", G, "/api/chat/{p}/messages?freelancer={f}", APP, 403),
                row("otherFreelancer", P, "/api/chat/{p}/send?freelancer={f}", APP, 403),
                row("otherFreelancer", P, "/api/chat/{p}/read?freelancer={f}", APP, 403),
                row("otherFreelancer", G, "/api/chat/{p}/conversation?freelancer={f}", APP, 403),
                row("otherFreelancer", G, "/api/chat/{p}/messages", APP, 403),
                row("otherFreelancer", P, "/api/chat/{p}/send", APP, 403),
                row("client", P, "/api/chat/{p}/send?freelancer={o}", APP, 403),
                row("client", G, "/api/chat/{p}/messages?freelancer={o}", APP, 403),
                // Chat through a report is for admins only
                row("anon", G, "/api/report/1/messages", null, 401),
                row("client", G, "/api/report/1/messages", null, 403),
                row("freelancer", G, "/api/report/1/messages", null, 403),
                row("anon", G, "/api/report/1/attachments/1", null, 401),
                row("client", G, "/api/report/1/attachments/1", null, 403),
                row("freelancer", G, "/api/report/1/attachments/1", null, 403),
                // The applicant before the client's first message
                row("freelancer", G, "/api/chat/{p}/messages", APP, 403),
                row("freelancer", P, "/api/chat/{p}/read", APP, 403),
                row("freelancer", G, "/api/chat/{p}/conversation", APP, 403),
                row("freelancer", P, "/api/chat/{p}/send", APP, 409),
                // Nobody can write once the project is over
                row("client", P, "/api/chat/{p}/send?freelancer={f}", EXP, 409),
                row("client", P, "/api/chat/{p}/send", APP, 409),
                row("client", P, "/api/chat/{p}/send", DONE, 409),
                row("freelancer", P, "/api/chat/{p}/send", DONE, 409));
    }

    @ParameterizedTest(name = "{0} {1} {2} on {3} -> {4}")
    @MethodSource("forbiddenCells")
    void forbiddenCellIsNeverSuccessful(String actor, HttpMethod method, String path, ProjectStatus state, int expected)
            throws Exception {
        Project project = createProject(client, state == null ? ProjectStatus.PENDING : state);
        if (state == ProjectStatus.IN_PROGRESS || state == ProjectStatus.COMPLETED) {
            project.setFreelancer(freelancer);
            project = projects.save(project);
        }
        Application application = applicationFor(project, freelancer);
        String url = path.replace("{p}", String.valueOf(project.getId()))
                .replace("{a}", String.valueOf(application.getId()))
                .replace("{f}", freelancer.getUsername())
                .replace("{o}", otherFreelancer.getUsername())
                .replace("{u}", String.valueOf(otherClient.getId()));

        MockHttpServletRequestBuilder request = MockMvcRequestBuilders.request(method, url);
        User caller = switch (actor) {
            case "admin" -> admin;
            case "client" -> client;
            case "otherClient" -> otherClient;
            case "freelancer" -> freelancer;
            case "otherFreelancer" -> otherFreelancer;
            default -> null;
        };
        if (caller != null) {
            request.header("Authorization", bearer(tokenFor(caller)));
        }
        if (method == HttpMethod.POST || method == HttpMethod.PUT) {
            // One body that is valid for every endpoint, so validation never masks the permission check.
            request.contentType(MediaType.APPLICATION_JSON).content(validBody());
        }
        mvc.perform(request).andExpect(status().is(expected));
    }

    @Test
    void matrixHasNoSuccessfulRow() {
        // Guards the data table itself: every expected status is a rejection.
        forbiddenCells().forEach(a -> {
            int expected = (int) a.get()[4];
            org.junit.jupiter.api.Assertions.assertTrue(
                    expected == 401 || expected == 403 || expected == 409, "row expects " + expected);
        });
    }

    private Application applicationFor(Project project, User applicant) {
        Application a = new Application();
        a.setProject(project);
        a.setFreelancer(applicant);
        a.setCover_letter("Hello");
        a.setCreated_at(LocalDateTime.now());
        a.setApplicationStatus(ApplicationStatus.WAITING);
        a.setCvFilePath(applicant.getUsername() + "/" + project.getId() + "/cv.pdf");
        return applications.save(a);
    }

    private String validBody() throws Exception {
        return json.writeValueAsString(java.util.Map.of(
                "title", "Matrix project",
                "description", "Matrix description",
                "budget", 100,
                "deadline", LocalDate.now().plusDays(30).toString(),
                "reason", "matrix",
                "content", "matrix message"));
    }
}
