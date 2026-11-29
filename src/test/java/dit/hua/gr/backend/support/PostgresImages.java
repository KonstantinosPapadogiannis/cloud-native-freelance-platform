package dit.hua.gr.backend.support;

import org.testcontainers.utility.DockerImageName;

/** The PostgreSQL image of every integration test, pinned by digest to the one the deployments run. */
public final class PostgresImages {
    public static final DockerImageName PGVECTOR = DockerImageName
            .parse("pgvector/pgvector:0.8.7-pg15-bookworm"
                    + "@sha256:e0b617fffc06dd37323ee99873c7a8683f19f1dce34633670262b0113ce32638")
            .asCompatibleSubstituteFor("postgres");

    private PostgresImages() {
    }
}
