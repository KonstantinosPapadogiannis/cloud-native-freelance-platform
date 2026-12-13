package dit.hua.gr.backend.voice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * With the default {@code app.voice.enabled=false}, voice does not exist: every endpoint is a 404, nothing of it
 * loads, and ElevenLabs is never asked, even though credentials and the stub address are set.
 */
class VoiceDisabledIT extends VoiceItSupport {

    @Autowired
    private ApplicationContext context;

    @Test
    void everyVoiceEndpointIsNotFoundWithAJwt() throws Exception {
        String alice = alice();

        for (MockHttpServletRequestBuilder request : requests()) {
            mvc.perform(request.header("Authorization", alice))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.code").value("NOT_FOUND"));
        }
        assertThat(STUB.calls()).isEmpty();
    }

    @Test
    void everyVoiceEndpointNeedsAJwtFirst() throws Exception {
        for (MockHttpServletRequestBuilder request : requests()) {
            mvc.perform(request)
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        }
        assertThat(STUB.calls()).isEmpty();
    }

    @Test
    void noVoiceBeanIsLoaded() {
        assertThat(context.getBeanNamesForType(ElevenLabsClient.class)).isEmpty();
        assertThat(context.getBeanNamesForType(VoiceBudget.class)).isEmpty();
        assertThat(context.getBeanNamesForType(VoiceController.class)).isEmpty();
        assertThat(context.containsBean("voiceSttTokenLimiter")).isFalse();
        assertThat(context.containsBean("voiceSpeechLimiter")).isFalse();
        assertThat(STUB.calls()).isEmpty();
    }

    private static MockHttpServletRequestBuilder[] requests() {
        return new MockHttpServletRequestBuilder[] {
            get("/api/voice/config"),
            post("/api/voice/stt-token"),
            post("/api/voice/speech").contentType(MediaType.APPLICATION_JSON).content(speech("Καλησπέρα.")),
            get("/api/voice/anything-else")
        };
    }
}
