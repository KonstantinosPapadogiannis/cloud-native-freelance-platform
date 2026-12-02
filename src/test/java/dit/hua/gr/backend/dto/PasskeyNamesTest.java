package dit.hua.gr.backend.dto;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import java.time.Duration;
import org.junit.jupiter.api.Test;

class PasskeyNamesTest {

    @Test
    void breaksAndTheSpaceAroundThemBecomeOneSpace() {
        assertThat(PasskeyNames.oneLine(" a \r\n   b  c\t")).isEqualTo("a b  c");
        assertThat(PasskeyNames.oneLine("\n\r ")).isEmpty();
        assertThat(PasskeyNames.oneLine(null)).isNull();
    }

    /** The name is cleaned before its length is checked, so a huge one must not cost more than reading it. */
    @Test
    void aHugeRunOfSpacesIsCleanedInLinearTime() {
        String name = "a" + " ".repeat(500_000) + "b";

        assertTimeoutPreemptively(
                Duration.ofSeconds(2),
                () -> assertThat(PasskeyNames.oneLine(name)).isEqualTo(name));
    }
}
