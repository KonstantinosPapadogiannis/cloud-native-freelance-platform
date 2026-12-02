package dit.hua.gr.backend.support;

import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.service.AuthSessionService;
import dit.hua.gr.backend.service.JwtService;
import java.time.LocalDate;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** Shared base for integration tests: full context, MockMvc and small data helpers. */
@SpringBootTest(classes = BackendApplication.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestClockConfig.class)
public abstract class ApiTestBase {

    private static final AtomicInteger SEQ = new AtomicInteger();

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected ObjectMapper json;

    @Autowired
    protected UserRepository users;

    @Autowired
    protected ProjectRepository projects;

    @Autowired
    protected JwtService jwtService;

    @Autowired
    protected AuthSessionService sessions;

    @Autowired
    protected MutableClock clock;

    /** Every test shares one context and so one clock: one that stops or moves it must not leave it so. */
    @AfterEach
    void resetTheClock() {
        clock.reset();
    }

    /** Creates and persists a user. The username is suffixed to stay unique across tests. */
    protected User createUser(String username, Role role, boolean verified) {
        String unique = username + "-" + SEQ.incrementAndGet();
        User u = new User();
        u.setUsername(unique);
        u.setEmail(unique + "@example.test");
        u.setPassword("{noop}test-password");
        u.setRole(role);
        u.setVerified(verified);
        return users.save(u);
    }

    protected String tokenFor(User u) {
        return sessions.start(u, SessionMethod.PASSWORD);
    }

    protected Project createProject(User client, ProjectStatus status) {
        Project p = new Project();
        p.setTitle("Test project");
        p.setDescription("Test description");
        p.setBudget(100.0);
        p.setDeadline(LocalDate.now().plusDays(30));
        p.setClient(client);
        p.setProjectStatus(status);
        return projects.save(p);
    }

    protected static String bearer(String token) {
        return "Bearer " + token;
    }
}
