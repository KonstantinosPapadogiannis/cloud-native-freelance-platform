package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dit.hua.gr.backend.support.PostgresImages;
import java.io.IOException;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

/**
 * The deployment creates the {@code knowledge_service} role with a script, because migrations hold no passwords. The
 * script runs on an empty volume before Flyway, and by hand on a database that is already migrated.
 */
@Testcontainers(disabledWithoutDocker = true)
class KnowledgeRoleBootstrapPostgresIT {
    private static final String SCRIPT = "docker/postgres/init/10-knowledge-role.sh";
    private static final String SERVICE_ROLE = "knowledge_service";
    private static final String PASSWORD_VARIABLE = "KNOWLEDGE_DB_PASSWORD";
    // Quotes, spaces and a dollar sign must reach the database unchanged.
    private static final String SERVICE_PASSWORD = "it's a $test \"only\"";
    private static final String INSERT_BUILD = "INSERT INTO knowledge.build (model, dimension, corpus_hash, status) "
            + "VALUES ('model', 3, 'hash', 'building') RETURNING id";

    @Test
    void emptyVolumeGetsTheRoleBeforeTheMigration() {
        try (var postgres = postgres()
                .withEnv(PASSWORD_VARIABLE, SERVICE_PASSWORD)
                .withCopyFileToContainer(script(), "/docker-entrypoint-initdb.d/10-knowledge-role.sh")) {
            postgres.start();

            migrate(postgres);

            assertServiceReachesKnowledgeOnly(postgres);
        }
    }

    @Test
    void migratedDatabaseGetsRoleAndGrantsAndAcceptsASecondRun() throws Exception {
        try (var postgres = postgres().withCopyFileToContainer(script(), "/tmp/knowledge-role.sh")) {
            postgres.start();
            migrate(postgres);

            assertSucceeds(run(postgres, SERVICE_PASSWORD));
            assertSucceeds(run(postgres, SERVICE_PASSWORD));

            assertServiceReachesKnowledgeOnly(postgres);
        }
    }

    @Test
    void emptyPasswordIsRefused() throws Exception {
        try (var postgres = postgres().withCopyFileToContainer(script(), "/tmp/knowledge-role.sh")) {
            postgres.start();

            ExecResult result = run(postgres, "");

            assertThat(result.getExitCode()).isNotZero();
            assertThat(result.getStderr()).contains(PASSWORD_VARIABLE);
            assertThat(owner(postgres)
                            .queryForObject(
                                    "SELECT count(*) FROM pg_roles WHERE rolname = ?", Integer.class, SERVICE_ROLE))
                    .isZero();
        }
    }

    private static void assertServiceReachesKnowledgeOnly(PostgreSQLContainer<?> postgres) {
        var service = jdbc(postgres, SERVICE_ROLE, SERVICE_PASSWORD);
        assertThat(service.queryForObject(INSERT_BUILD, Long.class)).isPositive();
        assertThatThrownBy(() -> service.queryForList("SELECT * FROM public.users"))
                .hasStackTraceContaining("permission denied");
    }

    private static void assertSucceeds(ExecResult result) {
        assertThat(result.getExitCode()).as(result.getStderr()).isZero();
    }

    private static ExecResult run(PostgreSQLContainer<?> postgres, String password)
            throws IOException, InterruptedException {
        return postgres.execInContainer("env", PASSWORD_VARIABLE + "=" + password, "/tmp/knowledge-role.sh");
    }

    private static PostgreSQLContainer<?> postgres() {
        return new PostgreSQLContainer<>(PostgresImages.PGVECTOR);
    }

    private static MountableFile script() {
        return MountableFile.forHostPath(SCRIPT, 0755);
    }

    private static void migrate(PostgreSQLContainer<?> postgres) {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .load()
                .migrate();
    }

    private static JdbcTemplate owner(PostgreSQLContainer<?> postgres) {
        return jdbc(postgres, postgres.getUsername(), postgres.getPassword());
    }

    private static JdbcTemplate jdbc(PostgreSQLContainer<?> postgres, String user, String password) {
        return new JdbcTemplate(new DriverManagerDataSource(postgres.getJdbcUrl(), user, password));
    }
}
