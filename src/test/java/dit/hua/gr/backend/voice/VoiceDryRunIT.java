package dit.hua.gr.backend.voice;

import static dit.hua.gr.backend.voice.VoiceControllerIT.expectProblem;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Dry-run for UI tests and screenshots: speech is silence and the STT token is fake, with no key, no budget and no
 * request to ElevenLabs. The allowlist, the limits per minute and the request checks still apply.
 */
@TestPropertySource(properties = {"app.voice.enabled=true", "app.voice.dry-run=true", "app.voice.api-key="})
class VoiceDryRunIT extends VoiceItSupport {

    /** PCM16 mono at 24 kHz: 48 bytes per millisecond. */
    private static final int BYTES_PER_MS = 48;

    @Test
    void voiceIsOnWithoutAKey() throws Exception {
        mvc.perform(get("/api/voice/config").header("Authorization", alice()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.limits.dailyCharsLeft").value(2_000));
        assertThat(STUB.calls()).isEmpty();
    }

    @Test
    void speechIsSilenceAsLongAsTheTextWouldTake() throws Exception {
        String alice = alice();

        byte[] audio = speak(alice, speech("Καλησπέρα."))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_OCTET_STREAM))
                .andExpect(header().string("X-Voice-Dry-Run", "true"))
                .andExpect(header().string("X-Voice-Format", "pcm_s16le_24000"))
                .andExpect(header().string("X-Accel-Buffering", "no"))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(header().exists("X-Voice-Request-Id"))
                .andReturn()
                .getResponse()
                .getContentAsByteArray();

        assertThat(audio).hasSize(10 * 50 * BYTES_PER_MS);
        for (byte b : audio) {
            assertThat(b).isZero();
        }
        byte[] shortest = speak(alice, speech("Ναι")).andReturn().getResponse().getContentAsByteArray();
        byte[] longest =
                speak(alice, speech("α".repeat(400))).andReturn().getResponse().getContentAsByteArray();
        assertThat(shortest).hasSize(200 * BYTES_PER_MS);
        assertThat(longest).hasSize(5_000 * BYTES_PER_MS);
        assertThat(STUB.calls()).isEmpty();
    }

    @Test
    void theSttTokenIsFakeAndCostsNothing() throws Exception {
        String alice = alice();

        mvc.perform(post("/api/voice/stt-token").header("Authorization", alice))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Voice-Dry-Run", "true"))
                .andExpect(jsonPath("$.token").value(org.hamcrest.Matchers.startsWith("dry-run-")))
                .andExpect(jsonPath("$.query.model_id").value("scribe_v2_realtime"));
        assertThat(STUB.calls()).isEmpty();
    }

    @Test
    void nothingIsCountedAgainstTheDay() throws Exception {
        String alice = alice();

        speak(alice, speech("α".repeat(400))).andExpect(status().isOk());

        mvc.perform(get("/api/voice/config").header("Authorization", alice))
                .andExpect(jsonPath("$.limits.dailyCharsLeft").value(2_000));
    }

    @Test
    void theAllowlistTheChecksAndTheLimitStillApply() throws Exception {
        expectProblem(speak(outsider(), speech("Γεια.")), 403, "VOICE_NOT_ALLOWED");
        String alice = alice();
        expectProblem(speak(alice, "{\"text\":\"\",\"purpose\":\"answer\"}"), 400, "VOICE_BAD_REQUEST");
        for (int i = 0; i < 30; i++) {
            speak(alice, speech("Ναι.")).andExpect(status().isOk());
        }
        expectProblem(speak(alice, speech("Ναι.")), 429, "VOICE_RATE_LIMITED");
        assertThat(STUB.calls()).isEmpty();
    }

    private ResultActions speak(String authorization, String body) throws Exception {
        return mvc.perform(post("/api/voice/speech")
                .header("Authorization", authorization)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }
}
