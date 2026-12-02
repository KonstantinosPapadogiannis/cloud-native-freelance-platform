package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.support.PostgresImages;
import java.util.List;
import java.util.Map;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** A database at version 16 with real accounts: the passkey migration changes none of them and only adds tables. */
@Testcontainers(disabledWithoutDocker = true)
class PasskeyMigrationPostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    @Test
    void accountsFromVersion16SurviveAndPasskeyTablesAppear() {
        var dataSource =
                new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        Flyway.configure().dataSource(dataSource).target("16").load().migrate();
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.update("INSERT INTO users (username, email, password, role, is_verified, created_at) "
                + "VALUES ('anna', 'anna@example.test', 'hash', 'CLIENT', true, now())");
        List<Map<String, Object>> before = jdbc.queryForList("SELECT * FROM users");
        Integer anna = jdbc.queryForObject("SELECT id FROM users", Integer.class);

        Flyway.configure().dataSource(dataSource).load().migrate();

        // Later migrations may add columns; the ones that existed at version 16 must be untouched.
        String columns = String.join(", ", before.get(0).keySet());
        assertThat(jdbc.queryForList("SELECT " + columns + " FROM users")).isEqualTo(before);
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM flyway_schema_history WHERE version = '17' AND success", Integer.class))
                .isEqualTo(1);

        jdbc.update("INSERT INTO webauthn_users (user_id, handle) VALUES (?, 'handle-1')", anna);
        jdbc.update(
                "INSERT INTO webauthn_credentials (user_id, credential_id, public_key, signature_count, "
                        + "uv_initialized, transports, backup_eligible, backup_state, label, created_at) "
                        + "VALUES (?, 'credential-1', decode('00', 'hex'), 0, true, 'internal', false, false, 'Laptop', now())",
                anna);
        jdbc.update(
                "INSERT INTO webauthn_challenges (id, purpose, challenge, user_id, expires_at) "
                        + "VALUES (repeat('a', 64), 'REGISTRATION', 'c', ?, now())",
                anna);

        jdbc.update("DELETE FROM users WHERE id = ?", anna);

        for (String table : List.of("webauthn_users", "webauthn_credentials", "webauthn_challenges")) {
            assertThat(jdbc.queryForObject("SELECT count(*) FROM " + table, Integer.class))
                    .as(table)
                    .isZero();
        }
    }
}
