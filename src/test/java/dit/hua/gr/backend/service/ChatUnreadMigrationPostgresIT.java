package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.support.PostgresImages;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** V30 on PostgreSQL: a deploy over existing messages emails nobody about them. */
@Testcontainers(disabledWithoutDocker = true)
class ChatUnreadMigrationPostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    @Test
    void messagesFromBeforeTheMigrationSendNothing() {
        var dataSource =
                new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        var jdbc = new JdbcTemplate(dataSource);
        // The part of the version 29 schema the migration touches.
        jdbc.execute("CREATE TABLE users (id INTEGER PRIMARY KEY)");
        jdbc.execute("CREATE TABLE chat_messages (id INTEGER PRIMARY KEY, read_at TIMESTAMP, timestamp TIMESTAMP)");
        jdbc.execute("CREATE TABLE mails (id INTEGER PRIMARY KEY, mail_type VARCHAR(40) NOT NULL, "
                + "CONSTRAINT mails_mail_type_check CHECK (mail_type IN ('VERIFICATION')))");
        jdbc.execute("INSERT INTO users VALUES (1)");
        jdbc.execute("INSERT INTO chat_messages (id) VALUES (10)");

        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V30__chat_unread_email.sql"))
                .execute(dataSource);
        jdbc.execute("INSERT INTO chat_messages (id) VALUES (11)");

        assertThat(jdbc.queryForList("SELECT id FROM chat_messages WHERE email_handled_at IS NULL", Integer.class))
                .containsExactly(11);
        assertThat(jdbc.queryForList("SELECT id FROM chat_messages WHERE email_sent", Integer.class))
                .isEmpty();
        assertThat(jdbc.queryForObject("SELECT chat_email_enabled FROM users", Boolean.class))
                .isTrue();
        jdbc.execute("INSERT INTO mails VALUES (1, 'CHAT_UNREAD')");
        jdbc.execute("INSERT INTO mails VALUES (2, 'SECURITY_NOTIFICATION')");
    }
}
