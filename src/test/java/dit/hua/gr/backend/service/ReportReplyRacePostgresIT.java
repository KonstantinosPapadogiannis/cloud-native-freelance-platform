package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.support.PostgresImages;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Admins deciding the same report at the same moment, on the real schema with its trigger: nobody gets a 5xx, the
 * time of the first reply stays the first one's, and no reply is lost or removed.
 */
@Testcontainers(disabledWithoutDocker = true)
class ReportReplyRacePostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    private static final int RACERS = 6;

    private final HttpClient http = HttpClient.newHttpClient();

    @Test
    void racingAdminsGetNo5xxAndTheFirstReplyTimeNeverMoves() throws Exception {
        try (ConfigurableApplicationContext app = new SpringApplicationBuilder(BackendApplication.class)
                .profiles("test")
                .run(
                        "--spring.datasource.url=" + POSTGRES.getJdbcUrl(),
                        "--spring.datasource.username=" + POSTGRES.getUsername(),
                        "--spring.datasource.password=" + POSTGRES.getPassword(),
                        "--spring.datasource.driverClassName=org.postgresql.Driver",
                        "--spring.jpa.database-platform=org.hibernate.dialect.PostgreSQLDialect",
                        "--spring.flyway.enabled=true",
                        "--spring.jpa.hibernate.ddl-auto=validate",
                        "--server.port=0")) {
            String base = "http://localhost" + ":" + app.getEnvironment().getProperty("local.server.port");
            JdbcTemplate jdbc = app.getBean(JdbcTemplate.class);
            UserRepository users = app.getBean(UserRepository.class);
            ProjectRepository projects = app.getBean(ProjectRepository.class);
            AuthSessionService sessions = app.getBean(AuthSessionService.class);

            User admin = user(users, "race-admin", Role.ADMIN);
            User client = user(users, "race-client", Role.CLIENT);
            Project project = new Project();
            project.setTitle("Race project");
            project.setDescription("d");
            project.setBudget(10.0);
            project.setDeadline(LocalDate.now().plusDays(5));
            project.setClient(client);
            project.setProjectStatus(ProjectStatus.IN_PROGRESS);
            project = projects.save(project);

            String adminToken = sessions.start(admin, SessionMethod.PASSWORD);
            String clientToken = sessions.start(client, SessionMethod.PASSWORD);
            int id = fileReport(base, clientToken, project.getId());

            List<Integer> statuses = race(base, adminToken, id);
            assertThat(statuses).hasSize(RACERS).containsOnly(200);

            var row = jdbc.queryForMap(
                    "SELECT reporter_reply, reporter_reply_at, reporter_reply_updated_at FROM reports WHERE id = ?",
                    id);
            assertThat((String) row.get("reporter_reply")).startsWith("Απάντηση ");
            assertThat(row.get("reporter_reply_at")).isNotNull();
            assertThat(((java.sql.Timestamp) row.get("reporter_reply_updated_at")).toInstant())
                    .isAfterOrEqualTo(((java.sql.Timestamp) row.get("reporter_reply_at")).toInstant());
            // one first reply and the rest corrections: exactly one "added" notification
            assertThat(jdbc.queryForObject(
                            "SELECT count(*) FROM notifications WHERE type = 'REPORT_REPLY_ADDED'", Integer.class))
                    .isEqualTo(1);

            // and the first-reply time is still the one the first decision wrote
            var first = (java.sql.Timestamp) row.get("reporter_reply_at");
            assertThat(race(base, adminToken, id)).containsOnly(200);
            assertThat(jdbc.queryForObject(
                            "SELECT reporter_reply_at FROM reports WHERE id = ?", java.sql.Timestamp.class, id))
                    .isEqualTo(first);
        }
    }

    private static User user(UserRepository users, String name, Role role) {
        User u = new User();
        u.setUsername(name);
        u.setEmail(name + "@example.test");
        u.setPassword("{noop}test-password");
        u.setRole(role);
        u.setVerified(true);
        return users.save(u);
    }

    private int fileReport(String base, String token, int projectId) throws Exception {
        HttpResponse<String> r = http.send(
                HttpRequest.newBuilder(URI.create(base + "/api/report"))
                        .header("Authorization", "Bearer " + token)
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(
                                "{\"projectId\":" + projectId + ",\"reason\":\"Δεν παραδόθηκε\"}"))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        assertThat(r.statusCode()).isEqualTo(201);
        return Integer.parseInt(r.body().replaceAll(".*\"id\":(\\d+).*", "$1"));
    }

    private List<Integer> race(String base, String adminToken, int id) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(RACERS);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (int i = 0; i < RACERS; i++) {
                String body =
                        "{\"status\":\"RESOLVED\",\"reporterReply\":\"Απάντηση " + System.nanoTime() + "-" + i + "\"}";
                results.add(pool.submit(() -> {
                    start.await();
                    return http.send(
                                    HttpRequest.newBuilder(URI.create(base + "/api/report/" + id))
                                            .header("Authorization", "Bearer " + adminToken)
                                            .header("Content-Type", "application/json")
                                            .PUT(HttpRequest.BodyPublishers.ofString(body))
                                            .build(),
                                    HttpResponse.BodyHandlers.discarding())
                            .statusCode();
                }));
            }
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : results) {
                statuses.add(f.get(60, TimeUnit.SECONDS));
            }
            return statuses;
        } finally {
            pool.shutdownNow();
        }
    }
}
