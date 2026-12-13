package dit.hua.gr.backend.voice;

import static dit.hua.gr.backend.voice.VoiceControllerIT.expectProblem;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;

/** Voice switched on without the voice ID: it stays off for everyone, and ElevenLabs is never asked. */
@TestPropertySource(properties = {"app.voice.enabled=true", "app.voice.voice-id="})
class VoiceWithoutCredentialsIT extends VoiceItSupport {

    @Test
    void voiceIsOffEvenForAnAllowedUser() throws Exception {
        String alice = alice();

        mvc.perform(get("/api/voice/config").header("Authorization", alice))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"enabled\":false}", true));
        expectProblem(
                mvc.perform(post("/api/voice/stt-token").header("Authorization", alice)), 503, "VOICE_UNAVAILABLE");
        expectProblem(
                mvc.perform(post("/api/voice/speech")
                        .header("Authorization", alice)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(speech("Γεια."))),
                503,
                "VOICE_UNAVAILABLE");
        assertThat(STUB.calls()).isEmpty();
    }
}
