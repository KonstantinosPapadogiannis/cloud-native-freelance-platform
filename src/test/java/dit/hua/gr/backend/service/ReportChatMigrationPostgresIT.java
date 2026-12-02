package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dit.hua.gr.backend.support.PostgresImages;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** V13 on PostgreSQL: existing reports get the conversation they would have recorded when filed. */
@Testcontainers(disabledWithoutDocker = true)
class ReportChatMigrationPostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    @Test
    void backfillsTheConversationEachReportConcerns() {
        var dataSource =
                new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        var jdbc = new JdbcTemplate(dataSource);
        // The part of the version 12 schema the migration touches.
        jdbc.execute("CREATE TABLE users (id INTEGER PRIMARY KEY)");
        jdbc.execute("CREATE TABLE projects (id INTEGER PRIMARY KEY, client_id INTEGER REFERENCES users (id), "
                + "freelancer_id INTEGER REFERENCES users (id))");
        jdbc.execute(
                "CREATE TABLE reports (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects (id), "
                        + "reporter_id INTEGER NOT NULL REFERENCES users (id), reported_user_id INTEGER REFERENCES users (id))");
        // 1 is the client, 2 the assignee, 3 an applicant.
        jdbc.execute("INSERT INTO users VALUES (1), (2), (3)");
        jdbc.execute("INSERT INTO projects VALUES (10, 1, 2), (11, 1, NULL)");
        jdbc.execute("INSERT INTO reports VALUES (100, 10, 2, 1), (101, 10, 3, 2), (102, 10, 1, 3), "
                + "(103, 10, 1, NULL), (104, 11, 1, NULL)");

        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V13__report_chat_freelancer.sql"))
                .execute(dataSource);

        assertThat(jdbc.queryForList(
                        "SELECT id || ':' || coalesce(chat_freelancer_id::text, '-') FROM reports ORDER BY id",
                        String.class))
                .containsExactly("100:2", "101:3", "102:3", "103:2", "104:-");
        assertThatThrownBy(() -> jdbc.execute("INSERT INTO reports VALUES (105, 10, 1, NULL, 99)"))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
