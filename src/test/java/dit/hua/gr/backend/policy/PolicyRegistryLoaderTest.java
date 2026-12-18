package dit.hua.gr.backend.policy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.model.Role;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.Set;
import java.util.TimeZone;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.ContextConfiguration;

@DataJpaTest
@ActiveProfiles("test")
@ContextConfiguration(classes = BackendApplication.class)
class PolicyRegistryLoaderTest {

    @Autowired
    PolicyDocumentRepository documents;

    @Autowired
    PolicyVersionRepository versions;

    @TempDir
    Path root;

    @BeforeEach
    void setUp() throws IOException {
        write("terms", 1, "published", "[PUBLIC]", "### TERMS-1 First\nBody one.\n");
        write("terms", 2, "draft", "[PUBLIC]", "### TERMS-1 First\nBody two.\n");
        write("handbook", 1, "published", "[ADMIN]", "### HB-1 Secret\nAdmin only.\n");
    }

    private Path write(String slug, int version, String status, String audiences, String body) throws IOException {
        Path file = root.resolve(slug).resolve(version + ".md");
        Files.createDirectories(file.getParent());
        Files.writeString(
                file,
                "---\nslug: " + slug + "\ntitle: Title of " + slug + "\nversion: " + version
                        + "\nstatus: " + status + "\neffective_from: 2026-12-01\naudiences: " + audiences
                        + "\nlegal_review: pending\nchange_summary: Summary.\n---\n\n" + body);
        return file;
    }

    private PolicyRegistryLoader loader() {
        return new PolicyRegistryLoader(
                documents, versions, new PathMatchingResourcePatternResolver(), "file:" + root + "/*/*.md");
    }

    @Test
    void loadsPublishedSkipsDraft() {
        loader().load();

        assertThat(documents.count()).isEqualTo(2);
        assertThat(versions.count()).isEqualTo(2);
        var visible = versions.findVisible("terms", LocalDate.of(2026, 12, 1), Set.of("PUBLIC"));
        assertThat(visible).hasSize(1);
        assertThat(visible.get(0).getVersion()).isEqualTo(1);
        assertThat(visible.get(0).getBody()).contains("Body one.");
        assertThat(visible.get(0).getSha256()).hasSize(64);
    }

    @Test
    void effectiveDateDoesNotDependOnTheJvmZone() {
        TimeZone previous = TimeZone.getDefault();
        TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"));
        try {
            loader().load();
        } finally {
            TimeZone.setDefault(previous);
        }

        assertThat(versions.findAll())
                .extracting(PolicyVersion::getEffectiveFrom)
                .containsOnly(LocalDate.of(2026, 12, 1));
    }

    @Test
    void secondLoadIsIdempotent() {
        loader().load();
        loader().load();

        assertThat(documents.count()).isEqualTo(2);
        assertThat(versions.count()).isEqualTo(2);
    }

    @Test
    void changedPublishedFileFailsStartup() throws IOException {
        loader().load();
        write("terms", 1, "published", "[PUBLIC]", "### TERMS-1 First\nEdited after publishing.\n");

        assertThatThrownBy(() -> loader().load())
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("terms")
                .hasMessageContaining("version 1");
    }

    @Test
    void visibleToMatchesAudiencesJson() throws IOException {
        Audiences audiences = new Audiences(new ObjectMapper());

        assertThat(audiences.visibleTo(null)).containsExactlyInAnyOrder("PUBLIC");
        assertThat(audiences.visibleTo(Role.CLIENT)).containsExactlyInAnyOrder("PUBLIC", "SIGNED_IN", "CLIENT");
        assertThat(audiences.visibleTo(Role.FREELANCER)).containsExactlyInAnyOrder("PUBLIC", "SIGNED_IN", "FREELANCER");
        assertThat(audiences.visibleTo(Role.ADMIN)).containsExactlyInAnyOrder("PUBLIC", "SIGNED_IN", "ADMIN");
    }
}
