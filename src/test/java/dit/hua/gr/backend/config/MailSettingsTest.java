package dit.hua.gr.backend.config;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class MailSettingsTest {
    private static final String FROM = "ErgoHub <no-reply@mail.test>";
    private static final String CONTACT = "contact@mail.test";

    @ParameterizedTest
    @CsvSource({
        "http://localhost:3010,      http://localhost:3010/login",
        "http://localhost:3010/,     http://localhost:3010/login",
        "https://x.test/ergohub//,   https://x.test/ergohub/login",
        "'  https://x.test  ',       https://x.test/login"
    })
    void linkJoinsBaseAndPath(String base, String expected) {
        assertEquals(expected, new MailSettings(base, FROM, CONTACT).link("/login"));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "",
                "   ",
                "localhost:3000",
                "ftp://x.test",
                "https://x.test?a=1",
                "https://x.test#top",
                "http://"
            })
    void rejectsInvalidBaseUrl(String base) {
        var ex = assertThrows(IllegalStateException.class, () -> new MailSettings(base, FROM, CONTACT));
        assertTrue(ex.getMessage().contains("APP_BASE_URL"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "ErgoHub", "no-reply@", "a@x.test, b@x.test"})
    void rejectsInvalidSender(String from) {
        var ex = assertThrows(IllegalStateException.class, () -> new MailSettings("https://x.test", from, CONTACT));
        assertTrue(ex.getMessage().contains("APP_MAIL_FROM"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "ErgoHub", "contact@", "a@x.test, b@x.test"})
    void rejectsInvalidContactAddress(String contact) {
        var ex = assertThrows(IllegalStateException.class, () -> new MailSettings("https://x.test", FROM, contact));
        assertTrue(ex.getMessage().contains("CONTACT_EMAIL"));
    }
}
