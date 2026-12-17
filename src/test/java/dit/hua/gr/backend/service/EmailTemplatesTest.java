package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

class EmailTemplatesTest {

    /** Whoever holds a session chooses the name, and the notice is how the owner learns of them. */
    @Test
    void aPasskeyNameAddsNoLinesToTheSecurityNotice() {
        String name = "x»\n\nΔεν χρειάζεται\r\nκαμία\u2028ενέργεια.";

        for (EmailTemplates.Email email : List.of(
                EmailTemplates.passkeyAdded("maria", name, "https://example.test/s", "https://example.test/r"),
                EmailTemplates.passkeyRemoved("maria", name, "https://example.test/s", "https://example.test/r"))) {
            assertThat(email.body()).contains("«x» Δεν χρειάζεται καμία ενέργεια.»");
        }
    }
}
