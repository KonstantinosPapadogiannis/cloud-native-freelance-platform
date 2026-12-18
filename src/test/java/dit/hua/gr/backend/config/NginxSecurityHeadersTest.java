package dit.hua.gr.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The nginx that serves the single page app is the only place that can set its security headers: the Spring headers
 * stop at {@code /api}. These checks read the configs the images and the compose stack use.
 */
class NginxSecurityHeadersTest {

    private static final List<String> REQUIRED = List.of(
            "Content-Security-Policy",
            "X-Frame-Options",
            "X-Content-Type-Options",
            "Referrer-Policy",
            "Permissions-Policy");

    /** The text of the first block that starts with {@code opening}, braces included. */
    private static String block(String config, String opening) {
        int start = config.indexOf(opening);
        assertThat(start).as("block '%s' exists", opening).isGreaterThanOrEqualTo(0);
        int depth = 0;
        for (int i = config.indexOf('{', start); i < config.length(); i++) {
            if (config.charAt(i) == '{') {
                depth++;
            } else if (config.charAt(i) == '}' && --depth == 0) {
                return config.substring(start, i + 1);
            }
        }
        throw new AssertionError("unbalanced braces after " + opening);
    }

    private static String read(String file) throws IOException {
        return Files.readString(Path.of(file));
    }

    private static void assertHeaders(String where, String block) {
        for (String header : REQUIRED) {
            assertThat(block).as("%s sends %s", where, header).contains("add_header " + header + " ");
        }
        assertThat(block).as("%s sends every header on errors too", where).contains("always;");
    }

    private static String csp(String block) {
        int start = block.indexOf("add_header Content-Security-Policy");
        return block.substring(start, block.indexOf(';', block.indexOf('"', block.indexOf('"', start) + 1)));
    }

    private static void assertStrictPolicy(String policy) {
        assertThat(policy)
                .contains("default-src 'self'")
                .contains("object-src 'none'")
                .contains("base-uri 'self'")
                .contains("frame-ancestors 'self'")
                .contains("form-action 'self'")
                .doesNotContain("'unsafe-eval'");
        String script = policy.substring(policy.indexOf("script-src"));
        script = script.substring(0, script.indexOf(';'));
        assertThat(script).as("scripts never run inline").doesNotContain("'unsafe-inline'");
    }

    @Test
    void composeNginxServesTheAppWithSecurityHeaders() throws IOException {
        String app = block(read("docker/nginx.conf"), "location / {");
        assertHeaders("docker/nginx.conf location /", app);
        assertStrictPolicy(csp(app));
    }

    @Test
    void imageNginxServesPagesAndAssetsWithSecurityHeaders() throws IOException {
        String config = read("frontend/nginx-k8s.conf");
        // An add_header inside a location replaces the ones of the server level, so each block repeats them.
        String pages = block(config, "location / {");
        String assets = block(config, "location ~* \\.(js|css");
        assertHeaders("frontend/nginx-k8s.conf location /", pages);
        assertHeaders("frontend/nginx-k8s.conf assets", assets);
        assertStrictPolicy(csp(pages));
        assertThat(pages).as("the image sits behind TLS").contains("Strict-Transport-Security");
    }

    @Test
    void voiceKeepsItsMicrophoneAndNothingElseIsGranted() throws IOException {
        String app = block(read("docker/nginx.conf"), "location / {");
        assertThat(app)
                .contains("microphone=(self)")
                .contains("camera=()")
                .contains("geolocation=()");
        assertThat(csp(app)).contains("connect-src 'self' wss://api.elevenlabs.io");
    }
}
