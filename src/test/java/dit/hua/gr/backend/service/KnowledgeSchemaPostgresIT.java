package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dit.hua.gr.backend.support.PostgresImages;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Schema {@code knowledge} holds the chunks and embeddings of the assistant corpus. The knowledge service reads and
 * writes it with its own database role, which reaches nothing else.
 */
@Testcontainers(disabledWithoutDocker = true)
class KnowledgeSchemaPostgresIT {
    private static final String SERVICE_ROLE = "knowledge_service";
    private static final String SERVICE_PASSWORD = "service-test-only";
    private static final String INSERT_BUILD = "INSERT INTO knowledge.build (model, dimension, corpus_hash, status) "
            + "VALUES ('model', 3, 'hash', 'building') RETURNING id";

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    private static JdbcTemplate owner;

    @BeforeAll
    static void createServiceRoleThenMigrate() {
        owner = jdbc(POSTGRES, POSTGRES.getUsername(), POSTGRES.getPassword());
        owner.execute("CREATE ROLE " + SERVICE_ROLE + " LOGIN PASSWORD '" + SERVICE_PASSWORD + "'");
        migrate(POSTGRES);
    }

    @Test
    void vectorExtensionIsInstalled() {
        assertThat(owner.queryForObject("SELECT extversion FROM pg_extension WHERE extname = 'vector'", String.class))
                .isEqualTo("0.8.7");
    }

    @Test
    void serviceRoleCanWriteKnowledgeOnly() {
        var service = jdbc(POSTGRES, SERVICE_ROLE, SERVICE_PASSWORD);

        Long build = service.queryForObject(INSERT_BUILD, Long.class);

        assertThat(build).isPositive();
        assertThatThrownBy(() -> service.queryForList("SELECT * FROM public.users"))
                .hasStackTraceContaining("permission denied");
    }

    @Test
    void migrationRunsWhenServiceRoleIsMissing() {
        try (var postgres = new PostgreSQLContainer<>(PostgresImages.PGVECTOR)) {
            postgres.start();

            migrate(postgres);

            var jdbc = jdbc(postgres, postgres.getUsername(), postgres.getPassword());
            assertThat(jdbc.queryForObject("SELECT count(*) FROM knowledge.chunk", Integer.class))
                    .isZero();
        }
    }

    @Test
    void greekVectorIsGenerated() {
        Long build = owner.queryForObject(INSERT_BUILD, Long.class);
        owner.update(
                "INSERT INTO knowledge.chunk (build_id, kind, audiences, effective_from, body) "
                        + "VALUES (?, 'help', ARRAY['CLIENT'], current_date, 'Αξιολόγηση πελάτη')",
                build);

        assertThat(owner.queryForObject(
                        "SELECT tsv_greek @@ to_tsquery('greek', 'αξιολογ:*') FROM knowledge.chunk WHERE build_id = ?",
                        Boolean.class,
                        build))
                .isTrue();
    }

    private static void migrate(PostgreSQLContainer<?> postgres) {
        Flyway.configure()
                .dataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())
                .load()
                .migrate();
    }

    private static JdbcTemplate jdbc(PostgreSQLContainer<?> postgres, String user, String password) {
        return new JdbcTemplate(new DriverManagerDataSource(postgres.getJdbcUrl(), user, password));
    }
}
