package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.support.PostgresImages;
import dit.hua.gr.backend.util.NameKeys;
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
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * A database at version 15 with real accounts: the provider sign-in migration changes none of them, and adds what
 * accounts without a password need.
 */
@Testcontainers(disabledWithoutDocker = true)
class OAuthMigrationPostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpClient http = HttpClient.newHttpClient();

    @Test
    void accountsFromVersion15SurviveAndPasswordlessRowsBecomePossible() throws Exception {
        var dataSource =
                new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        Flyway.configure().dataSource(dataSource).target("15").load().migrate();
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
                        "SELECT count(*) FROM flyway_schema_history WHERE version = '16' AND success", Integer.class))
                .isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM users WHERE email_verified", Integer.class))
                .isZero();

        // Since version 27 a row written outside the application carries the key of its username.
        jdbc.update(
                "INSERT INTO users (username, username_key, email, role, is_verified, created_at) "
                        + "VALUES ('eleni', ?, 'eleni@example.test', 'CLIENT', false, now())",
                NameKeys.of("eleni"));
        Integer eleni = idOf(jdbc, "eleni");
        Integer anna = idOf(jdbc, "anna");
        jdbc.update("INSERT INTO mails (recipient, subject, content, mail_type, sent, sent_at) "
                + "VALUES ('a@example.test', 's', 'c', 'SECURITY_NOTIFICATION', true, now())");
        insertIdentity(jdbc, eleni, "GOOGLE", "subject-1");
        assertThatThrownBy(() -> insertIdentity(jdbc, anna, "GOOGLE", "subject-1"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> insertIdentity(jdbc, eleni, "GOOGLE", "subject-2"))
                .isInstanceOf(DataIntegrityViolationException.class);

        jdbc.update("DELETE FROM users WHERE id = ?", eleni);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM external_identities", Integer.class))
                .isZero();
    }

    private static Integer idOf(JdbcTemplate jdbc, String username) {
        return jdbc.queryForObject("SELECT id FROM users WHERE username = ?", Integer.class, username);
    }

    private static void insertIdentity(JdbcTemplate jdbc, Integer userId, String provider, String subject) {
        jdbc.update(
                "INSERT INTO external_identities (user_id, provider, subject, created_at) VALUES (?, ?, ?, now())",
                userId,
                provider,
                subject);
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
