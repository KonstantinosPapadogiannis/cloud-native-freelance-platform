package dit.hua.gr.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * The backend counts sign-in failures per client address and takes that address from X-Forwarded-For, because Spring
 * trusts the header whenever the peer is on a private network (always the case for a container). The nginx in front
 * is the first hop, so it must set the header to the address it saw. Appending to what the client sent lets anyone
 * pick a new address per request and never reach the limit.
 */
class NginxForwardedForTest {

    private static final Pattern DIRECTIVE = Pattern.compile("proxy_set_header\\s+X-Forwarded-For\\s+([^;]+);");

    @Test
    void edgeNginxReplacesTheClientSuppliedForwardedFor() throws IOException {
        String config = Files.readString(Path.of("docker/nginx.conf"));
        Matcher m = DIRECTIVE.matcher(config);
        List<String> values = m.results().map(r -> r.group(1).trim()).toList();
        assertThat(values).as("X-Forwarded-For directives").isNotEmpty();
        assertThat(values)
                .as("every proxied location sets the header to the peer address")
                .allMatch("$remote_addr"::equals);
    }
}
