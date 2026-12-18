package dit.hua.gr.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

/**
 * Only the web page is meant to be reached from other machines. The database, the object store, the mail catcher, the
 * backend and the CI server run with development credentials and must answer on this machine only.
 */
class ComposePortsTest {

    @SuppressWarnings("unchecked")
    @Test
    void everythingButTheWebPageListensOnTheLoopbackOnly() throws IOException {
        Map<String, Object> compose;
        try (Reader in = Files.newBufferedReader(Path.of("docker/docker-compose.yml"))) {
            compose = new Yaml().load(in);
        }
        Map<String, Map<String, Object>> services = (Map<String, Map<String, Object>>) compose.get("services");
        for (String name : List.of("postgres", "backend", "minio", "mailhog", "jenkins")) {
            List<Object> ports = (List<Object>) services.get(name).get("ports");
            assertThat(ports).as("%s publishes ports", name).isNotEmpty();
            assertThat(ports.stream().map(String::valueOf).toList())
                    .as("%s binds every published port to 127.0.0.1", name)
                    .allMatch(port -> port.startsWith("127.0.0.1:"));
        }
    }
}
