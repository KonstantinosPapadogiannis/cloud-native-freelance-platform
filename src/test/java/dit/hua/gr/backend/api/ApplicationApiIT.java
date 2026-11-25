package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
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
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class ApplicationApiIT extends ApiTestBase {

    @Autowired ApplicationRepository applications;

    User admin, client, otherClient, freelancer, otherFreelancer;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        otherClient = createUser("client2", Role.CLIENT, true);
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

    private Application createApplication(Project p, User f) {
        Application a = new Application();
        a.setProject(p);
        a.setFreelancer(f);
        a.setCover_letter("Hello");
        a.setCreated_at(java.time.LocalDateTime.now());
        a.setApplicationStatus(ApplicationStatus.WAITING);
        return applications.save(a);
    }

    private static String letter(String text) {
        return "{\"coverLetter\":\"" + text + "\"}";
    }

    // ---- IDOR on the username aliases ----

    @Test
    void aliasWithOtherUsernameReturns403() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        send(freelancer, post("/api/project/" + p.getId() + "/apply/" + otherFreelancer.getUsername())
                .contentType(MediaType.TEXT_PLAIN).content("Hi"), null).andExpect(status().isForbidden());
        send(freelancer, get("/api/freelancer/" + otherFreelancer.getUsername() + "/my-applications"), null)
                .andExpect(status().isForbidden());
        send(client, get("/api/client/" + otherClient.getUsername() + "/my-applications"), null)
                .andExpect(status().isForbidden());
        assertThat(applications.findByProject(p)).isEmpty();
    }

    @Test
    void aliasWithOwnUsernameWorks() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        send(freelancer, post("/api/project/" + p.getId() + "/apply/" + freelancer.getUsername())
                .contentType(MediaType.TEXT_PLAIN).content("Hi"), null).andExpect(status().isCreated());
        send(freelancer, get("/api/freelancer/" + freelancer.getUsername() + "/my-applications"), null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
        send(client, get("/api/client/" + client.getUsername() + "/my-applications"), null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void meEndpointsListOnlyOwnApplications() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        Project q = createProject(otherClient, ProjectStatus.APPROVED);
        createApplication(p, freelancer);
        createApplication(q, otherFreelancer);
        send(freelancer, get("/api/me/applications"), null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].freelancer").value(freelancer.getUsername()));
        send(client, get("/api/me/project-applications"), null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
        send(client, get("/api/me/applications"), null).andExpect(status().isForbidden());
        send(freelancer, get("/api/me/project-applications"), null).andExpect(status().isForbidden());
    }

    // ---- apply ----

    @Test
    void applyCreatesApplicationForTheCaller() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        send(freelancer, post("/api/projects/" + p.getId() + "/applications"), letter("I can do it"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.freelancer").value(freelancer.getUsername()))
                .andExpect(jsonPath("$.applicationStatus").value("WAITING"));
    }

    @Test
    void applyAsClientReturns403() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        send(otherClient, post("/api/projects/" + p.getId() + "/applications"), letter("x"))
                .andExpect(status().isForbidden());
    }

    @Test
    void applyToPendingProjectReturns409ProjectWrongState() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        send(freelancer, post("/api/projects/" + p.getId() + "/applications"), letter("x"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PROJECT_WRONG_STATE"));
    }

    @Test
    void applyToUnknownProjectReturns404() throws Exception {
        send(freelancer, post("/api/projects/999999/applications"), letter("x"))
                .andExpect(status().isNotFound());
    }

    @Test
    void applyTwiceReturns409ApplicationDuplicate() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        send(freelancer, post("/api/projects/" + p.getId() + "/applications"), letter("x"))
                .andExpect(status().isCreated());
        send(freelancer, post("/api/projects/" + p.getId() + "/applications"), letter("x"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("APPLICATION_DUPLICATE"));
        assertThat(applications.findByProject(p)).hasSize(1);
    }

    @Test
    void applyWithCoverLetterTooLongReturns400() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        send(freelancer, post("/api/projects/" + p.getId() + "/applications"), letter("a".repeat(2001)))
                .andExpect(status().isBadRequest());
        send(freelancer, post("/api/projects/" + p.getId() + "/applications"), letter("a".repeat(2000)))
                .andExpect(status().isCreated());
    }

    // ---- accept ----

    @Test
    void acceptMovesProjectToInProgressAndAssignsFreelancer() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        Application a = createApplication(p, freelancer);
        send(client, put("/api/application/" + a.getId() + "/approve"), null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.applicationStatus").value("APPROVED"));
        Project reloaded = projects.findById(p.getId()).orElseThrow();
        assertThat(reloaded.getProjectStatus()).isEqualTo(ProjectStatus.IN_PROGRESS);
        assertThat(reloaded.getFreelancer().getId()).isEqualTo(freelancer.getId());
    }

    @Test
    void acceptRejectsOtherWaitingApplications() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        Application a = createApplication(p, freelancer);
        Application b = createApplication(p, otherFreelancer);
        send(client, put("/api/application/" + a.getId() + "/approve"), null).andExpect(status().isOk());
        assertThat(applications.findById(b.getId()).orElseThrow().getApplicationStatus())
                .isEqualTo(ApplicationStatus.REJECTED);
    }

    @Test
    void otherClientCannotAcceptReturns403() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        Application a = createApplication(p, freelancer);
        send(otherClient, put("/api/application/" + a.getId() + "/approve"), null)
                .andExpect(status().isForbidden());
        assertThat(projects.findById(p.getId()).orElseThrow().getProjectStatus()).isEqualTo(ProjectStatus.APPROVED);
    }

    @Test
    void acceptOnNonApprovedProjectReturns409() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        Application a = createApplication(p, freelancer);
        send(client, put("/api/application/" + a.getId() + "/approve"), null)
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PROJECT_WRONG_STATE"));
    }

    @Test
    void secondAcceptOnSameProjectReturns409() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        Application a = createApplication(p, freelancer);
        Application b = createApplication(p, otherFreelancer);
        send(client, put("/api/application/" + a.getId() + "/approve"), null).andExpect(status().isOk());
        send(client, put("/api/application/" + b.getId() + "/approve"), null).andExpect(status().isConflict());
        assertThat(projects.findById(p.getId()).orElseThrow().getFreelancer().getId()).isEqualTo(freelancer.getId());
    }

    @Test
    void concurrentAcceptsLeaveExactlyOneWinner() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        Application a = createApplication(p, freelancer);
        Application b = createApplication(p, otherFreelancer);
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Callable<Integer> accA = () -> {
                go.await();
                return send(client, put("/api/application/" + a.getId() + "/approve"), null)
                        .andReturn().getResponse().getStatus();
            };
            Callable<Integer> accB = () -> {
                go.await();
                return send(client, put("/api/application/" + b.getId() + "/approve"), null)
                        .andReturn().getResponse().getStatus();
            };
            Future<Integer> fa = pool.submit(accA);
            Future<Integer> fb = pool.submit(accB);
            go.countDown();
            int sa = fa.get();
            int sb = fb.get();
            assertThat(java.util.List.of(sa, sb)).containsExactlyInAnyOrder(200, 409);
        } finally {
            pool.shutdownNow();
        }
        long approved = applications.findByProject(p).stream()
                .filter(x -> x.getApplicationStatus() == ApplicationStatus.APPROVED).count();
        assertThat(approved).isEqualTo(1);
        assertThat(projects.findById(p.getId()).orElseThrow().getProjectStatus()).isEqualTo(ProjectStatus.IN_PROGRESS);
    }

    // ---- reject ----

    @Test
    void rejectByOwnerOk() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        Application a = createApplication(p, freelancer);
        send(client, put("/api/application/" + a.getId() + "/reject"), null)
                .andExpect(status().isOk()).andExpect(jsonPath("$.applicationStatus").value("REJECTED"));
        assertThat(projects.findById(p.getId()).orElseThrow().getProjectStatus()).isEqualTo(ProjectStatus.APPROVED);
    }

    @Test
    void rejectByOtherClientReturns403() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        Application a = createApplication(p, freelancer);
        send(otherClient, put("/api/application/" + a.getId() + "/reject"), null)
                .andExpect(status().isForbidden());
    }

    @Test
    void rejectAlreadyDecidedApplicationReturns409() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        Application a = createApplication(p, freelancer);
        send(client, put("/api/application/" + a.getId() + "/reject"), null).andExpect(status().isOk());
        send(client, put("/api/application/" + a.getId() + "/approve"), null)
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("APPLICATION_WRONG_STATE"));
    }

    // ---- admin delete ----

    @Test
    void adminDeletingProjectWithApplicationsDoesNotReturn500() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        createApplication(p, freelancer);
        createApplication(p, otherFreelancer);
        send(admin, delete("/api/project/" + p.getId()), null).andExpect(status().isNoContent());
        assertThat(applications.findByProject(p)).isEmpty();
    }
}
