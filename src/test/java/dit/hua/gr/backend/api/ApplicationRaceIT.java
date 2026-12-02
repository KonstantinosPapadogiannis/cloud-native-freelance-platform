package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Decisions on one project that arrive at the same moment: exactly one wins and the data stays consistent. */
class ApplicationRaceIT extends ApiTestBase {

    private static final int ROUNDS = 15;

    @Autowired
    ApplicationRepository applications;

    User client;
    String clientToken;

    @BeforeEach
    void setUp() {
        client = createUser("client", Role.CLIENT, true);
        clientToken = tokenFor(client);
    }

    private Application waiting(Project p, User freelancer) {
        Application a = new Application();
        a.setProject(p);
        a.setFreelancer(freelancer);
        a.setApplicationStatus(ApplicationStatus.WAITING);
        a.setCover_letter("Hello");
        a.setCreated_at(LocalDateTime.now());
        return applications.save(a);
    }

    private MockHttpServletRequestBuilder as(String token, MockHttpServletRequestBuilder b, String body) {
        b = b.header("Authorization", bearer(token));
        return body == null ? b : b.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private List<Integer> together(MockHttpServletRequestBuilder... calls) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(calls.length);
        CountDownLatch gate = new CountDownLatch(1);
        try {
            List<Future<Integer>> futures = new ArrayList<>();
            for (MockHttpServletRequestBuilder call : calls) {
                futures.add(pool.submit(() -> {
                    gate.await();
                    return mvc.perform(call).andReturn().getResponse().getStatus();
                }));
            }
            gate.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : futures) {
                statuses.add(f.get(30, TimeUnit.SECONDS));
            }
            return statuses;
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void acceptAndRejectOfOneApplicationNeverBothSucceed() throws Exception {
        for (int i = 0; i < ROUNDS; i++) {
            Project p = createProject(client, ProjectStatus.APPROVED);
            Application a = waiting(p, createUser("freelancer", Role.FREELANCER, true));

            List<Integer> statuses = together(
                    as(clientToken, put("/api/application/" + a.getId() + "/approve"), null),
                    as(clientToken, put("/api/application/" + a.getId() + "/reject"), null));

            assertThat(statuses).as("round " + i).containsExactlyInAnyOrder(200, 409);
            ApplicationStatus decided =
                    applications.findById(a.getId()).orElseThrow().getApplicationStatus();
            ProjectStatus project = projects.findById(p.getId()).orElseThrow().getProjectStatus();
            if (statuses.get(0) == 200) {
                assertThat(decided).as("round " + i).isEqualTo(ApplicationStatus.APPROVED);
                assertThat(project).as("round " + i).isEqualTo(ProjectStatus.IN_PROGRESS);
            } else {
                assertThat(decided).as("round " + i).isEqualTo(ApplicationStatus.REJECTED);
                assertThat(project).as("round " + i).isEqualTo(ProjectStatus.APPROVED);
            }
        }
    }

    @Test
    void anApplicationArrivingDuringAnAcceptIsNotLeftWaiting() throws Exception {
        for (int i = 0; i < ROUNDS; i++) {
            Project p = createProject(client, ProjectStatus.APPROVED);
            Application a = waiting(p, createUser("freelancer", Role.FREELANCER, true));
            User late = createUser("late", Role.FREELANCER, true);

            List<Integer> statuses = together(
                    as(clientToken, put("/api/application/" + a.getId() + "/approve"), null),
                    as(
                            tokenFor(late),
                            post("/api/projects/" + p.getId() + "/applications"),
                            "{\"coverLetter\":\"Hi\"}"));

            assertThat(statuses.get(0)).as("round " + i).isEqualTo(200);
            assertThat(statuses.get(1)).as("round " + i).isIn(201, 409);
            assertThat(applications.findByProject(p))
                    .as("round " + i + ": nothing may wait on a project in progress")
                    .noneMatch(x -> x.getApplicationStatus() == ApplicationStatus.WAITING);
        }
    }
}
