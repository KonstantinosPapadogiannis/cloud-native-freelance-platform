package dit.hua.gr.backend.passkey;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class RelyingPartyTest {

    @ParameterizedTest
    @CsvSource({
            "http://localhost:3010,                 localhost,        http://localhost:3010",
            "http://localhost:80,                   localhost,        http://localhost",
            "https://ergohub.example:443/app,       ergohub.example,  https://ergohub.example",
            "https://ErgoHub.Example:8443/,         ergohub.example,  https://ergohub.example:8443",
    })
    void comesFromTheBaseUrl(String baseUrl, String id, String origin) {
        assertThat(RelyingParty.from(baseUrl)).isEqualTo(new RelyingParty(id, origin));
    }
}
