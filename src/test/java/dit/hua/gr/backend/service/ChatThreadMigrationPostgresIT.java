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

/** V12 on PostgreSQL: existing messages land in the conversation of the project's assigned freelancer. */
@Testcontainers(disabledWithoutDocker = true)
class ChatThreadMigrationPostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    @Test
    void backfillsTheAssignedFreelancerAndDropsMessagesNobodyCouldSee() {
        var dataSource =
                new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        var jdbc = new JdbcTemplate(dataSource);
        // The part of the version 11 schema the migration touches.
        jdbc.execute("CREATE TABLE users (id INTEGER PRIMARY KEY)");
        jdbc.execute("CREATE TABLE projects (id INTEGER PRIMARY KEY, freelancer_id INTEGER REFERENCES users (id))");
        jdbc.execute("CREATE TABLE chat_messages (id BIGINT PRIMARY KEY, project_id INTEGER NOT NULL, "
                + "sender_id INTEGER NOT NULL, content VARCHAR(2000) NOT NULL, timestamp TIMESTAMP NOT NULL, "
                + "read_at TIMESTAMP)");
        jdbc.execute("INSERT INTO users VALUES (1), (2), (3)");
        jdbc.execute("INSERT INTO projects VALUES (10, 2), (11, 3), (12, NULL)");
        jdbc.execute("INSERT INTO chat_messages VALUES (100, 10, 1, 'a', now(), NULL), "
                + "(101, 10, 2, 'b', now(), now()), (102, 11, 1, 'c', now(), NULL), (103, 12, 1, 'd', now(), NULL)");

        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V12__chat_thread_freelancer.sql"))
                .execute(dataSource);

        assertThat(jdbc.queryForList("SELECT id || ':' || freelancer_id FROM chat_messages ORDER BY id", String.class))
                .containsExactly("100:2", "101:2", "102:3");
        assertThatThrownBy(() -> jdbc.execute("INSERT INTO chat_messages VALUES (104, 10, 1, 'e', now(), NULL, NULL)"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.execute("INSERT INTO chat_messages VALUES (105, 10, 1, 'f', now(), NULL, 99)"))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM pg_indexes WHERE indexname = 'idx_chat_messages_thread'", Integer.class))
                .isEqualTo(1);
    }
}
