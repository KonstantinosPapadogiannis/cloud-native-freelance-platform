package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dit.hua.gr.backend.support.PostgresImages;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** V33 on PostgreSQL: old reports get no reply, and the database itself protects the first-reply time. */
@Testcontainers(disabledWithoutDocker = true)
class ReportReplyMigrationPostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    @Test
    void oldReportsGetNoReplyAndTheFirstReplyTimeCannotMove() throws Exception {
        var dataSource =
                new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("CREATE TABLE reports (id INTEGER PRIMARY KEY, status varchar(20), admin_response varchar(2000))");
        jdbc.execute("INSERT INTO reports VALUES (1, 'RESOLVED', 'old internal note'), (2, 'PENDING', NULL)");

        String script = new String(
                new ClassPathResource("db/migration/V33__report_reporter_reply.sql")
                        .getInputStream()
                        .readAllBytes(),
                StandardCharsets.UTF_8);
        jdbc.execute(script); // the function body holds semicolons, so the file runs as one batch

        // nothing is backfilled: the internal note is not a reply
        assertThat(jdbc.queryForList("SELECT reporter_reply FROM reports", String.class))
                .containsOnlyNulls();

        jdbc.update(
                "UPDATE reports SET reporter_reply = 'first', reporter_reply_at = '2026-12-07 10:00:00' WHERE id = 1");
        // the correction time and the text may move, the first-reply time may not
        jdbc.update(
                "UPDATE reports SET reporter_reply = 'fixed', reporter_reply_updated_at = '2026-12-07 11:00:00' WHERE id = 1");
        assertThat(jdbc.queryForObject("SELECT reporter_reply_at::text FROM reports WHERE id = 1", String.class))
                .isEqualTo("2026-12-07 10:00:00");
        assertThatThrownBy(
                        () -> jdbc.update("UPDATE reports SET reporter_reply_at = '2026-12-08 10:00:00' WHERE id = 1"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("immutable");
        assertThatThrownBy(() -> jdbc.update("UPDATE reports SET reporter_reply_at = NULL WHERE id = 1"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("UPDATE reports SET reporter_reply = NULL WHERE id = 1"))
                .isInstanceOf(DataIntegrityViolationException.class);
        // unrelated columns still update freely
        jdbc.update("UPDATE reports SET status = 'DISMISSED', admin_response = 'x' WHERE id = 1");

        // consistency: a reply needs its first time, a blank reply is refused, no time without a reply
        assertThatThrownBy(() -> jdbc.update("UPDATE reports SET reporter_reply = 'no time' WHERE id = 2"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() ->
                        jdbc.update("UPDATE reports SET reporter_reply = '  ', reporter_reply_at = now() WHERE id = 2"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("UPDATE reports SET reporter_reply_at = now() WHERE id = 2"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
