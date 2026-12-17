package dit.hua.gr.backend.voice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/** Voice switched on, with the stub in place of ElevenLabs and the production timeouts. */
@TestPropertySource(properties = "app.voice.enabled=true")
class VoiceControllerIT extends VoiceItSupport {

    private static final String SPEECH = "/api/voice/speech";
    private static final String TOKEN = "/api/voice/stt-token";
    private static final String CONFIG = "/api/voice/config";
    private static final String TTS_PATH = "/v1/text-to-speech/";
    private static final String TOKEN_PATH = "/v1/single-use-token/";

    // Access

    @Test
    void everyEndpointNeedsAJwt() throws Exception {
        mvc.perform(get(CONFIG)).andExpect(status().isUnauthorized());
        mvc.perform(post(TOKEN)).andExpect(status().isUnauthorized());
        mvc.perform(post(SPEECH).contentType(MediaType.APPLICATION_JSON).content(speech("Γεια.")))
                .andExpect(status().isUnauthorized());
        assertThat(STUB.calls()).isEmpty();
    }

    @Test
    void aUserOutsideTheAllowlistSeesVoiceOffAndIsRefused() throws Exception {
        String outsider = outsider();

        mvc.perform(get(CONFIG).header("Authorization", outsider))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"enabled\":false}", true));
        expectProblem(mvc.perform(post(TOKEN).header("Authorization", outsider)), 403, "VOICE_NOT_ALLOWED");
        expectProblem(speak(outsider, speech("Γεια.")), 403, "VOICE_NOT_ALLOWED");
        assertThat(STUB.calls()).isEmpty();
    }

    // Config

    @Test
    void configDescribesVoiceWithoutTheVoiceIdTheKeyOrTheModels() throws Exception {
        String body = mvc.perform(get(CONFIG).header("Authorization", alice()))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {"enabled": true,
                         "stt": {"languageCode": "el", "sampleRate": 16000, "maxUtteranceSeconds": 60,
                                 "commitStrategy": "vad", "vadSilenceSeconds": 0.7},
                         "tts": {"format": "pcm_s16le", "sampleRate": 24000,
                                 "maxCharsPerRequest": 400, "maxCharsPerAnswer": 1200},
                         "limits": {"dailyCharsLeft": 2000}}
                        """, true))
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(body).doesNotContain(VOICE, KEY, "eleven_", "scribe");
        assertThat(STUB.calls()).isEmpty();
    }

    // STT token

    @Test
    void issuesASingleUseSttTokenForOneSession() throws Exception {
        JsonNode answer = json.readTree(mvc.perform(post(TOKEN).header("Authorization", alice()))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(header().doesNotExist("X-Voice-Dry-Run"))
                .andReturn()
                .getResponse()
                .getContentAsString());

        assertThat(answer.get("token").asText()).isEqualTo(ElevenLabsStub.TOKEN);
        assertThat(answer.get("expiresAt").asText())
                .isEqualTo(clock.instant().plus(Duration.ofMinutes(15)).toString());
        assertThat(answer.get("url").asText())
                .isEqualTo(STUB.baseUrl().replace("http://", "ws://") + "/v1/speech-to-text/realtime");
        assertThat(answer.get("query")).isEqualTo(json.readTree("""
                {"model_id": "scribe_v2_realtime", "language_code": "el", "audio_format": "pcm_16000",
                 "commit_strategy": "vad", "vad_silence_threshold_secs": 0.7, "include_timestamps": false,
                 "keyterms": ["ErgoHub", "project", "passkey"]}
                """));

        ElevenLabsStub.Call call = STUB.calls(TOKEN_PATH).getFirst();
        assertThat(call.method() + " " + call.path()).isEqualTo("POST /v1/single-use-token/realtime_scribe");
        assertThat(call.query()).isEqualTo("max_session_duration_seconds=90");
        assertThat(call.headers().getFirst("xi-api-key")).isEqualTo(KEY);
        assertThat(answer.toString()).doesNotContain(VOICE, KEY);
    }

    @Test
    void aFailedTokenIsUnavailableAndGivesItsCreditsBack() throws Exception {
        STUB.balance = exchange -> ElevenLabsStub.json(exchange, 200, ElevenLabsStub.balanceJson(10_036));
        STUB.token = exchange -> ElevenLabsStub.json(exchange, 503, "{\"detail\":{\"status\":\"busy\"}}");
        String alice = alice();

        expectProblem(mvc.perform(post(TOKEN).header("Authorization", alice)), 503, "VOICE_UNAVAILABLE");

        STUB.reset();
        STUB.balance = exchange -> ElevenLabsStub.json(exchange, 200, ElevenLabsStub.balanceJson(10_036));
        mvc.perform(post(TOKEN).header("Authorization", alice)).andExpect(status().isOk());
    }

    @Test
    void refusesTheSeventhTokenInAMinute() throws Exception {
        String alice = alice();
        for (int i = 0; i < 6; i++) {
            mvc.perform(post(TOKEN).header("Authorization", alice)).andExpect(status().isOk());
        }

        expectProblem(mvc.perform(post(TOKEN).header("Authorization", alice)), 429, "VOICE_RATE_LIMITED");
        assertThat(STUB.calls(TOKEN_PATH)).hasSize(6);

        clock.advance(Duration.ofMinutes(1).plusSeconds(1));
        mvc.perform(post(TOKEN).header("Authorization", alice)).andExpect(status().isOk());
    }

    // Speech

    @Test
    void streamsTheSpeechWithItsHeaders() throws Exception {
        byte[] pcm = ElevenLabsStub.pcm(20_000);
        STUB.speech = exchange -> ElevenLabsStub.audio(exchange, "req-7", pcm);
        String alice = alice();

        MvcResult result = speak(
                        alice,
                        "{\"text\":\"Βρήκα τρία νέα projects.\",\"previousRequestIds\":[\"req-5\",\"req-6\"],"
                                + "\"purpose\":\"answer\"}")
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_OCTET_STREAM))
                .andExpect(header().string("X-Voice-Format", "pcm_s16le_24000"))
                .andExpect(header().string("X-Voice-Request-Id", "req-7"))
                .andExpect(header().string("X-Accel-Buffering", "no"))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(header().doesNotExist("X-Voice-Dry-Run"))
                .andReturn();

        assertThat(result.getResponse().getContentAsByteArray()).isEqualTo(pcm);
        ElevenLabsStub.Call call = STUB.calls(TTS_PATH).getFirst();
        assertThat(call.path()).isEqualTo(TTS_PATH + VOICE + "/stream");
        JsonNode sent = json.readTree(call.bodyText());
        assertThat(sent.get("text").asText()).isEqualTo("Βρήκα τρία νέα projects.");
        assertThat(sent.get("previous_request_ids")).isEqualTo(json.readTree("[\"req-5\",\"req-6\"]"));
        assertThat(dailyCharsLeft(alice)).isEqualTo(2_000 - "Βρήκα τρία νέα projects.".length());
    }

    @Test
    void leavesTheRequestIdHeaderOutWhenElevenLabsSendsNone() throws Exception {
        STUB.speech = exchange -> {
            exchange.getResponseHeaders().add("Content-Type", "application/octet-stream");
            exchange.sendResponseHeaders(200, 4);
            exchange.getResponseBody().write(new byte[] {1, 2, 3, 4});
        };

        speak(alice(), speech("Γεια."))
                .andExpect(status().isOk())
                .andExpect(header().doesNotExist("X-Voice-Request-Id"))
                .andExpect(content().bytes(new byte[] {1, 2, 3, 4}));
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            value = {
                "402 | {\"detail\":{\"status\":\"payment_required\"}}             | 503 | VOICE_QUOTA",
                "401 | {\"detail\":{\"status\":\"quota_exceeded\"}}               | 503 | VOICE_QUOTA",
                "429 | {\"detail\":{\"status\":\"too_many_concurrent_requests\"}} | 503 | VOICE_UNAVAILABLE",
                "401 | {\"detail\":{\"status\":\"invalid_api_key\"}}              | 503 | VOICE_UNAVAILABLE",
                "500 | {\"detail\":\"internal\"}                                  | 503 | VOICE_UNAVAILABLE",
                "503 | upstream down                                              | 503 | VOICE_UNAVAILABLE"
            })
    void mapsUpstreamRefusalsBeforeTheFirstByteAndGivesTheCharactersBack(
            int upstream, String body, int status, String code) throws Exception {
        STUB.speech = exchange -> ElevenLabsStub.json(exchange, upstream, body);
        String alice = alice();

        expectProblem(speak(alice, speech("Καλησπέρα.")), status, code)
                .andExpect(header().doesNotExist("X-Voice-Format"));

        assertThat(dailyCharsLeft(alice)).isEqualTo(2_000);
    }

    @Test
    void timesOutWhenNoAudioComesWithinFiveSecondsAndKeepsTheCharge() throws Exception {
        STUB.speech = exchange -> {
            STUB.awaitRelease();
            ElevenLabsStub.audio(exchange, "late", ElevenLabsStub.pcm(10));
        };
        String alice = alice();

        long start = System.nanoTime();
        expectProblem(speak(alice, speech("Καλησπέρα.")), 504, "VOICE_TIMEOUT");

        assertThat(Duration.ofNanos(System.nanoTime() - start)).isBetween(Duration.ofSeconds(4), Duration.ofSeconds(9));
        assertThat(dailyCharsLeft(alice)).isEqualTo(2_000 - "Καλησπέρα.".length());
    }

    @Test
    void aStreamCutMidwayAbortsTheResponseInsteadOfEndingIt() throws Exception {
        STUB.speech = exchange -> ElevenLabsStub.cutAudio(exchange, ElevenLabsStub.pcm(16_000), 100_000);
        String alice = alice();

        assertThatThrownBy(() -> speak(alice, speech("Καλησπέρα.")))
                .satisfies(e -> assertThat(String.valueOf(e)).doesNotContain(VOICE, KEY));
        assertThat(dailyCharsLeft(alice)).isEqualTo(2_000 - "Καλησπέρα.".length());
    }

    @Test
    @DirtiesContext(methodMode = DirtiesContext.MethodMode.AFTER_METHOD)
    void aMissingVoiceClosesVoiceUntilARestart() throws Exception {
        STUB.speech = exchange -> ElevenLabsStub.json(exchange, 404, "{\"detail\":{\"status\":\"voice_not_found\"}}");
        String alice = alice();

        expectProblem(speak(alice, speech("Καλησπέρα.")), 503, "VOICE_UNAVAILABLE");
        int callsAfterTheFailure = STUB.calls().size();

        mvc.perform(get(CONFIG).header("Authorization", alice))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"enabled\":false}", true));
        expectProblem(speak(alice, speech("Καλησπέρα.")), 503, "VOICE_UNAVAILABLE");
        expectProblem(mvc.perform(post(TOKEN).header("Authorization", alice)), 503, "VOICE_UNAVAILABLE");
        assertThat(STUB.calls()).hasSize(callsAfterTheFailure);
    }

    @Test
    void refusesTheThirtyFirstSentenceInAMinute() throws Exception {
        String alice = alice();
        for (int i = 0; i < 30; i++) {
            speak(alice, speech("Ναι.")).andExpect(status().isOk());
        }

        expectProblem(speak(alice, speech("Ναι.")), 429, "VOICE_RATE_LIMITED");
        assertThat(STUB.calls(TTS_PATH)).hasSize(30);
    }

    @Test
    void refusesSpeechAndTokensOnceTheUserDayIsUsedUp() throws Exception {
        String alice = alice();
        String text = "α".repeat(400);
        for (int i = 0; i < 5; i++) {
            speak(alice, speech(text)).andExpect(status().isOk());
        }

        expectProblem(speak(alice, speech("Ναι.")), 429, "VOICE_BUDGET");
        expectProblem(mvc.perform(post(TOKEN).header("Authorization", alice)), 429, "VOICE_BUDGET");
        assertThat(STUB.calls(TTS_PATH)).hasSize(5);
        assertThat(STUB.calls(TOKEN_PATH)).isEmpty();
        assertThat(dailyCharsLeft(alice)).isZero();
        speak(bearer(tokenFor(allowedUser("voice-bob"))), speech("Ναι.")).andExpect(status().isOk());
    }

    @Test
    void refusesWhatWouldTakeTheBalanceBelowTheReserve() throws Exception {
        STUB.balance = exchange -> ElevenLabsStub.json(exchange, 200, ElevenLabsStub.balanceJson(10_100));
        String alice = alice();

        expectProblem(speak(alice, speech("α".repeat(101))), 429, "VOICE_BUDGET");
        speak(alice, speech("α".repeat(100))).andExpect(status().isOk());
        expectProblem(mvc.perform(post(TOKEN).header("Authorization", alice)), 429, "VOICE_BUDGET");
        assertThat(STUB.calls(TTS_PATH)).hasSize(1);
        assertThat(STUB.calls(TOKEN_PATH)).isEmpty();
    }

    @Test
    void failsClosedWhenTheBalanceCannotBeRead() throws Exception {
        STUB.balance = exchange -> ElevenLabsStub.json(exchange, 500, "{}");
        String alice = alice();

        expectProblem(speak(alice, speech("Ναι.")), 429, "VOICE_BUDGET");
        expectProblem(mvc.perform(post(TOKEN).header("Authorization", alice)), 429, "VOICE_BUDGET");
        assertThat(STUB.calls(TTS_PATH)).isEmpty();
        assertThat(STUB.calls(TOKEN_PATH)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"text\":\"\",\"purpose\":\"answer\"}",
                "{\"text\":\"   \",\"purpose\":\"answer\"}",
                "{\"purpose\":\"answer\"}",
                "{\"text\":\"Γεια.\"}",
                "{\"text\":\"Γεια.\",\"purpose\":\"story\"}",
                "{\"text\":\"Γεια.\",\"purpose\":\"answer\",\"previousRequestIds\":[\"a\",\"b\",\"c\",\"d\"]}",
                "{\"text\":\"Γεια.\",\"purpose\":\"answer\",\"previousRequestIds\":[\"a b\"]}",
                "{\"text\":\"Γεια.\",\"purpose\":\"answer\",\"previousRequestIds\":[null]}",
                "{\"text\":",
                "[]"
            })
    void refusesABadSpeechRequestWithoutCallingOut(String body) throws Exception {
        expectProblem(speak(alice(), body), 400, "VOICE_BAD_REQUEST");
        assertThat(STUB.calls()).isEmpty();
    }

    @Test
    void refusesTextLongerThanOneRequestAllows() throws Exception {
        String alice = alice();

        expectProblem(speak(alice, speech("α".repeat(401))), 400, "VOICE_BAD_REQUEST");
        speak(alice, speech("α".repeat(400))).andExpect(status().isOk());
    }

    @Test
    void errorsNeverCarryTheKeyOrTheVoiceId() throws Exception {
        STUB.speech = exchange -> ElevenLabsStub.json(
                exchange,
                404,
                "{\"detail\":{\"status\":\"voice_missing\",\"message\":\"Voice " + VOICE + " with key " + KEY + "\"}}");

        String body = expectProblem(speak(alice(), speech("Γεια.")), 503, "VOICE_UNAVAILABLE")
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(body).doesNotContain(VOICE, KEY, "voice_missing", "ElevenLabs");
    }

    private ResultActions speak(String authorization, String body) throws Exception {
        return mvc.perform(post(SPEECH)
                .header("Authorization", authorization)
                .accept(MediaType.APPLICATION_OCTET_STREAM)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private int dailyCharsLeft(String authorization) throws Exception {
        return json.readTree(mvc.perform(get(CONFIG).header("Authorization", authorization))
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .at("/limits/dailyCharsLeft")
                .asInt();
    }

    static ResultActions expectProblem(ResultActions actions, int status, String code) throws Exception {
        return actions.andExpect(status().is(status))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value(code))
                .andExpect(jsonPath("$.status").value(status));
    }
}
