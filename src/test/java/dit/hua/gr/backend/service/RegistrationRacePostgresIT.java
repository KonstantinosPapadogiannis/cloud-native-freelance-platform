package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.support.PostgresImages;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Sign-ups that race each other, on the real schema: one account per email whatever its case, and the losers get
 * 409, never 500.
 */
@Testcontainers(disabledWithoutDocker = true)
class RegistrationRacePostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    private static final int RACERS = 8;

    private final HttpClient http = HttpClient.newHttpClient();

    @Test
    void racingSignUpsCreateOneAccountAndAnswer409() throws Exception {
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
                        "--app.registration.max-per-hour=1000",
                        "--server.port=0")) {
            String base = "http://localhost:" + app.getEnvironment().getProperty("local.server.port");
            JdbcTemplate jdbc = app.getBean(JdbcTemplate.class);

            // Same username, same email.
            assertThat(race(base, i -> body("maria", "maria@example.test")))
                    .containsOnly(201, 409)
                    .containsOnlyOnce(201);
            // Different usernames, emails that differ only in case.
            assertThat(race(base, i -> body("eleni" + i, i % 2 == 0 ? "Eleni@Example.test" : "eleni@example.TEST")))
                    .containsOnly(201, 409)
                    .containsOnlyOnce(201);
            assertThat(jdbc.queryForObject(
                            "SELECT count(*) FROM users WHERE lower(email) = 'eleni@example.test'", Integer.class))
                    .isEqualTo(1);

            // Without a race, a case variant of a taken email is refused too.
            assertThat(register(base, body("eleni-late", "ELENI@EXAMPLE.TEST"))).isEqualTo(409);
        }
    }

    private interface Body {
        String of(int i);
    }

    private static String body(String username, String email) {
        return "{\"username\":\"" + username + "\",\"email\":\"" + email
                + "\",\"password\":\"long-enough-1\",\"role\":\"CLIENT\"}";
    }

    private List<Integer> race(String base, Body body) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(RACERS);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (int i = 0; i < RACERS; i++) {
                String json = body.of(i);
                results.add(pool.submit(() -> {
                    start.await();
                    return register(base, json);
                }));
            }
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> f : results) {
                statuses.add(f.get());
            }
            return statuses;
        } finally {
            pool.shutdownNow();
        }
    }

    private int register(String base, String json) throws Exception {
        return http.send(
                        HttpRequest.newBuilder(URI.create(base + "/api/register"))
                                .header("Content-Type", "application/json")
                                .POST(HttpRequest.BodyPublishers.ofString(json))
                                .build(),
                        HttpResponse.BodyHandlers.discarding())
                .statusCode();
    }
}
