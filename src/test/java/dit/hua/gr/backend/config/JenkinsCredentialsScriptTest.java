package dit.hua.gr.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * setup-jenkins-credentials.sh writes the Azure service principal secret to a file in the working directory. That file
 * must be readable by its owner only and must never be picked up by {@code git add .}.
 */
class JenkinsCredentialsScriptTest {

    @Test
    void credentialsFileIsCreatedPrivate() throws IOException {
        String script = Files.readString(Path.of("setup-jenkins-credentials.sh"));
        int umask = script.indexOf("umask 077");
        int write = script.indexOf("cat > \"$CREDS_FILE\"");
        assertThat(write).as("the script writes the credentials file").isPositive();
        assertThat(umask)
                .as("umask 077 is set before the file is written")
                .isPositive()
                .isLessThan(write);
    }

    @Test
    void credentialsFileIsGitIgnored() throws IOException {
        List<String> ignored = Files.readAllLines(Path.of(".gitignore")).stream()
                .map(String::trim)
                .toList();
        assertThat(ignored)
                .as("the generated azure-credentials-*.txt is ignored")
                .contains("azure-credentials-*.txt");
    }
}
