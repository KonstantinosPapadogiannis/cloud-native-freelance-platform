package dit.hua.gr.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;

/** A flaw in the backend must not hand the attacker root inside the container. */
class BackendImageUserTest {

    @Test
    void theRunStageDropsRootBeforeItStartsTheApp() throws IOException {
        List<String> lines = Files.readAllLines(Path.of("docker/Dockerfile.backend")).stream()
                .map(String::strip)
                .toList();
        int runStage = lines.lastIndexOf(lines.stream()
                .filter(l -> l.toUpperCase().startsWith("FROM "))
                .reduce((first, second) -> second)
                .orElseThrow());
        int entrypoint = lines.indexOf(lines.stream()
                .filter(l -> l.startsWith("ENTRYPOINT") || l.startsWith("CMD"))
                .findFirst()
                .orElseThrow());
        List<String> users = lines.subList(runStage, entrypoint).stream()
                .filter(l -> l.startsWith("USER "))
                .toList();
        assertThat(users).as("the run stage sets a USER before ENTRYPOINT").isNotEmpty();
        String user = users.get(users.size() - 1).substring("USER ".length()).strip();
        assertThat(user).isNotEqualTo("root").isNotEqualTo("0").doesNotStartWith("0:");
    }
}
