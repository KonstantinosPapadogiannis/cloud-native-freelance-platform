package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dit.hua.gr.backend.support.PostgresImages;
import dit.hua.gr.backend.util.NameKeys;
import java.util.List;
import java.util.Map;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Accounts and profiles from version 26 get the comparison keys of their names, and the names themselves stay as
 * they were, clashes included.
 */
@Testcontainers(disabledWithoutDocker = true)
class NameKeyMigrationPostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    @Test
    void existingNamesGetTheirKeysAndKeepTheirClashes() {
        var dataSource =
                new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        Flyway.configure().dataSource(dataSource).target("26").load().migrate();
        var jdbc = new JdbcTemplate(dataSource);
        insertUser(jdbc, "admin", null);
        insertUser(jdbc, "аdmin", "Ελένη Μάρκου");
        insertUser(jdbc, "eleni", "ΕΛΕΝΗ ΜΑΡΚΟΥ");
        insertUser(jdbc, "nikos", null);
        jdbc.update(
                "INSERT INTO freelancer_profiles (user_id, display_name, updated_at) VALUES (?, 'Νίκος Γεωργίου', now())",
                idOf(jdbc, "nikos"));
        List<Map<String, Object>> users = jdbc.queryForList("SELECT * FROM users ORDER BY id");
        List<Map<String, Object>> profiles = jdbc.queryForList("SELECT * FROM freelancer_profiles ORDER BY id");

        Flyway.configure().dataSource(dataSource).load().migrate();

        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM flyway_schema_history WHERE version = '27' AND success", Integer.class))
                .isEqualTo(1);
        assertThat(jdbc.queryForList("SELECT " + String.join(", ", users.get(0).keySet()) + " FROM users ORDER BY id"))
                .isEqualTo(users);
        assertThat(jdbc.queryForList("SELECT "
                        + String.join(", ", profiles.get(0).keySet()) + " FROM freelancer_profiles ORDER BY id"))
                .isEqualTo(profiles);

        for (Map<String, Object> row :
                jdbc.queryForList("SELECT username, username_key, display_name, display_name_key FROM users")) {
            String displayName = (String) row.get("display_name");
            assertThat(row.get("username_key")).isEqualTo(NameKeys.of((String) row.get("username")));
            assertThat(row.get("display_name_key")).isEqualTo(displayName == null ? null : NameKeys.of(displayName));
        }
        assertThat(jdbc.queryForObject("SELECT display_name_key FROM freelancer_profiles", String.class))
                .isEqualTo(NameKeys.of("Νίκος Γεωργίου"));
        // Clashes from before the check stay; nothing forces a rename.
        assertThat(jdbc.queryForObject(
                        "SELECT count(DISTINCT id) FROM users WHERE username_key = ?",
                        Integer.class,
                        NameKeys.of("admin")))
                .isEqualTo(2);
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM users WHERE display_name_key = ?",
                        Integer.class,
                        NameKeys.of("Ελένη Μάρκου")))
                .isEqualTo(2);

        assertThatThrownBy(() -> insertUser(jdbc, "no-key", null)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update(
                        "INSERT INTO freelancer_profiles (user_id, display_name) VALUES (?, 'Χωρίς Κλειδί')",
                        idOf(jdbc, "eleni")))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThat(jdbc.queryForList(
                        "SELECT indexname FROM pg_indexes WHERE indexname LIKE '%name_key_idx' ORDER BY indexname",
                        String.class))
                .containsExactly(
                        "freelancer_profiles_display_name_key_idx",
                        "users_display_name_key_idx",
                        "users_username_key_idx");
    }

    private static Integer idOf(JdbcTemplate jdbc, String username) {
        return jdbc.queryForObject("SELECT id FROM users WHERE username = ?", Integer.class, username);
    }

    private static void insertUser(JdbcTemplate jdbc, String username, String displayName) {
        jdbc.update(
                "INSERT INTO users (username, email, password, role, is_verified, created_at, display_name) "
                        + "VALUES (?, ?, 'hash', 'CLIENT', true, now(), ?)",
                username,
                username + "@example.test",
                displayName);
    }
}
