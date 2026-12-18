package dit.hua.gr.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * The playbooks apply Kubernetes manifests inline. A password or key written there as a literal value ends up in the
 * public repository, so every such variable must come from the freelance-secrets Secret instead.
 */
class AnsiblePlaybooksSecretsTest {

    private static final Pattern LITERAL_SECRET = Pattern.compile(
            "- name: (\\w*(?:PASSWORD|SECRET|KEY)\\w*)\\s*\\n\\s*value: *(\\S+)");

    @Test
    void noPlaybookCarriesALiteralPasswordOrKey() throws IOException {
        List<String> offenders = new ArrayList<>();
        try (Stream<Path> files = Files.list(Path.of("ansible"))) {
            for (Path file : files.filter(f -> f.toString().endsWith(".yml")).toList()) {
                Matcher m = LITERAL_SECRET.matcher(Files.readString(file));
                while (m.find()) {
                    offenders.add(file.getFileName() + ": " + m.group(1));
                }
            }
        }
        assertThat(offenders).as("variables set to a literal value").isEmpty();
    }
}
