package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.support.PostgresImages;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * A database at version 14 with real accounts: after the application migrates it to the session schema, the same
 * accounts sign in exactly as before, and nothing about them changes.
 */
@Testcontainers(disabledWithoutDocker = true)
class SessionMigrationPostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newHttpClient();

    @Test
    void accountsFromVersion14StillSignInAfterTheMigration() throws Exception {
        var dataSource =
                new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        Flyway.configure().dataSource(dataSource).target("14").load().migrate();
        var jdbc = new JdbcTemplate(dataSource);
        var bcrypt = new BCryptPasswordEncoder();
        insertUser(jdbc, "admin", "ADMIN", true, bcrypt.encode("admin-pass"));
        insertUser(jdbc, "anna", "CLIENT", true, bcrypt.encode("anna-pass"));
        insertUser(jdbc, "nikos", "FREELANCER", false, bcrypt.encode("nikos-pass"));
        List<Map<String, Object>> before = accounts(jdbc);

        try (ConfigurableApplicationContext app = new SpringApplicationBuilder(BackendApplication.class)
                .profiles("test")
                .run(
                        "--spring.datasource.url=" + POSTGRES.getJdbcUrl(),
                        "--spring.datasource.username=" + POSTGRES.getUsername(),
                        "--spring.datasource.password=" + POSTGRES.getPassword(),
                        "--spring.datasource.driverClassName=org.postgresql.Driver",
                        "--spring.jpa.database-platform=org.hibernate.dialect.PostgreSQLDialect",
                        "--spring.flyway.enabled=true",
                        "--spring.jpa.hibernate.ddl-auto=none",
                        "--server.port=0")) {
            String base = "http://localhost:" + app.getEnvironment().getProperty("local.server.port");

            for (String[] account : new String[][] {{"admin", "admin-pass"}, {"anna", "anna-pass"}}) {
                HttpResponse<String> login = login(base, account[0], account[1]);
                assertThat(login.statusCode()).as("login of " + account[0]).isEqualTo(200);
                String token = mapper.readTree(login.body()).path("token").asText();
                assertThat(claims(token).path("sid").asText())
                        .as("sid of " + account[0])
                        .isNotBlank();

                HttpResponse<String> session = http.send(
                        HttpRequest.newBuilder(URI.create(base + "/api/session"))
                                .header("Authorization", "Bearer " + token)
                                .GET()
                                .build(),
                        HttpResponse.BodyHandlers.ofString());
                assertThat(session.statusCode()).as("session of " + account[0]).isEqualTo(200);
            }

            HttpResponse<String> pending = login(base, "nikos", "nikos-pass");
            assertThat(pending.statusCode()).isEqualTo(403);
            assertThat(mapper.readTree(pending.body()).path("code").asText()).isEqualTo("ACCOUNT_PENDING");
            assertThat(login(base, "anna", "wrong-pass").statusCode()).isEqualTo(401);
        }

        assertThat(accounts(jdbc)).isEqualTo(before);
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM flyway_schema_history WHERE version = '15' AND success", Integer.class))
                .isEqualTo(1);
        Integer anna = jdbc.queryForObject("SELECT id FROM users WHERE username = 'anna'", Integer.class);
        assertThat(sessionsOf(jdbc, anna)).isPositive();
        jdbc.update("DELETE FROM users WHERE username = 'anna'");
        assertThat(sessionsOf(jdbc, anna)).isZero();
    }

    private static void insertUser(JdbcTemplate jdbc, String username, String role, boolean verified, String hash) {
        jdbc.update(
                "INSERT INTO users (username, email, password, role, is_verified, created_at) "
                        + "VALUES (?, ?, ?, ?, ?, now())",
                username,
                username + "@example.test",
                hash,
                role,
                verified);
    }

    private static List<Map<String, Object>> accounts(JdbcTemplate jdbc) {
        return jdbc.queryForList(
                "SELECT id, username, password, role, is_verified, token_version FROM users ORDER BY id");
    }

    private static int sessionsOf(JdbcTemplate jdbc, Integer userId) {
        return jdbc.queryForObject("SELECT count(*) FROM auth_sessions WHERE user_id = ?", Integer.class, userId);
    }

    private HttpResponse<String> login(String base, String username, String password) throws Exception {
        String body = mapper.writeValueAsString(Map.of("username", username, "password", password));
        return http.send(
                HttpRequest.newBuilder(URI.create(base + "/api/login"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }

    private JsonNode claims(String jwt) throws Exception {
        String payload = jwt.split("\\.")[1];
        return mapper.readTree(new String(Base64.getUrlDecoder().decode(payload), StandardCharsets.UTF_8));
    }
}
