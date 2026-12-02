package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.support.PostgresImages;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Flyway owns the schema and the application runs with {@code ddl-auto=validate}, so a missing migration stops it at
 * startup. Here an empty database is built by Flyway alone and Hibernate must find every table and column it maps.
 */
@Testcontainers(disabledWithoutDocker = true)
class SchemaValidationPostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    @Test
    void contextStartsWithFlywayAndValidate() {
        try (ConfigurableApplicationContext app = new SpringApplicationBuilder(BackendApplication.class)
                .profiles("test")
                .run(
                        "--spring.datasource.url=" + POSTGRES.getJdbcUrl(),
                        "--spring.datasource.username=" + POSTGRES.getUsername(),
                        "--spring.datasource.password=" + POSTGRES.getPassword(),
                        "--spring.datasource.driverClassName=org.postgresql.Driver",
                        "--spring.jpa.database-platform=org.hibernate.dialect.PostgreSQLDialect",
                        "--spring.flyway.enabled=true",
                        "--spring.jpa.hibernate.ddl-auto=validate",
                        "--server.port=0")) {
            var jdbc = app.getBean(JdbcTemplate.class);

            assertThat(app.isRunning()).isTrue();
            assertThat(jdbc.queryForObject("SELECT count(*) FROM flyway_schema_history WHERE success", Integer.class))
                    .isPositive();
            assertThat(jdbc.queryForObject(
                            "SELECT count(*) FROM flyway_schema_history WHERE NOT success", Integer.class))
                    .isZero();
            assertThat(jdbc.queryForObject(
                            "SELECT pg_get_constraintdef(oid) FROM pg_constraint"
                                    + " WHERE conname = 'assistant_action_status_check'",
                            String.class))
                    .contains("'UNKNOWN'");
        }
    }
}
