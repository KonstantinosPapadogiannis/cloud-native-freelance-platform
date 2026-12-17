package dit.hua.gr.backend.voice;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.web.client.RestClient;

/** Talks only to a local stub: no request in this class ever reaches ElevenLabs. */
@Timeout(value = 20, unit = TimeUnit.SECONDS)
class ElevenLabsClientTest {

    private static final String KEY = "test-only-key-value";
    private static final String VOICE = "test-only-voice-value";
    private static final ElevenLabsClient.Timeouts FAST = new ElevenLabsClient.Timeouts(
            Duration.ofMillis(500), Duration.ofMillis(500), Duration.ofMillis(300), Duration.ofMillis(500));

    private final ObjectMapper mapper = new ObjectMapper();
    private final List<Call> calls = new CopyOnWriteArrayList<>();
    private final CountDownLatch release = new CountDownLatch(1);
    private volatile Responder responder = exchange -> json(exchange, 200, "{}");
    private HttpServer server;
    private String baseUrl;
    private boolean stopped;
    private ExecutorService pool;
    private ElevenLabsClient client;

    private record Call(String method, String path, String query, Headers headers, String body) {}

    @FunctionalInterface
    private interface Responder {
        void respond(HttpExchange exchange) throws IOException, InterruptedException;
    }

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        pool = Executors.newCachedThreadPool();
        server.setExecutor(pool);
        server.createContext("/", exchange -> {
            calls.add(new Call(
                    exchange.getRequestMethod(),
                    exchange.getRequestURI().getRawPath(),
                    exchange.getRequestURI().getRawQuery(),
                    new Headers(exchange.getRequestHeaders()),
                    new String(exchange.getRequestBody().readAllBytes(), UTF_8)));
            try {
                responder.respond(exchange);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } finally {
                exchange.close();
            }
        });
        server.start();
        baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void stop() {
        release.countDown();
        if (client != null) {
            client.close();
        }
        stopServer();
        pool.shutdownNow();
    }

    // Balance

    @Test
    void readsTheBalanceAsLimitMinusCountWithTheKey() {
        responder = exchange ->
                json(exchange, 200, "{\"tier\":\"starter\",\"character_count\":795,\"character_limit\":40000}");

        assertThat(client().balance()).hasValue(39205);

        assertThat(calls).singleElement().satisfies(call -> {
            assertThat(call.method() + " " + call.path()).isEqualTo("GET /v1/user/subscription");
            assertThat(call.headers().getFirst("xi-api-key")).isEqualTo(KEY);
        });
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            value = {
                "500 | {\"detail\":\"boom\"}",
                "401 | {\"detail\":{\"status\":\"invalid_api_key\"}}",
                "200 | {\"character_limit\":40000}",
                "200 | not json"
            })
    void balanceIsUnreadableOnAnErrorOrAnIncompleteAnswer(int status, String body) {
        responder = exchange -> json(exchange, status, body);

        assertThat(client().balance()).isEmpty();
    }

    @Test
    void balanceIsUnreadableWhenTheServiceIsUnreachable() {
        stopServer();

        assertThat(client().balance()).isEmpty();
    }

    @Test
    void balanceIsUnreadableWithoutCredentialsAndNothingIsSent() {
        client = new ElevenLabsClient(properties("", ""), RestClient.builder(), FAST);

        assertThat(client.balance()).isEmpty();
        assertThat(calls).isEmpty();
    }

    // Single-use STT token

    @Test
    void issuesASingleUseRealtimeTokenForOneSession() {
        responder = exchange -> json(exchange, 200, "{\"token\":\"single-use-token\"}");

        assertThat(client().sttToken()).isEqualTo("single-use-token");

        assertThat(calls).singleElement().satisfies(call -> {
            assertThat(call.method() + " " + call.path()).isEqualTo("POST /v1/single-use-token/realtime_scribe");
            assertThat(call.query()).isEqualTo("max_session_duration_seconds=90");
            assertThat(call.headers().getFirst("xi-api-key")).isEqualTo(KEY);
            assertThat(call.body()).isEmpty();
        });
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            value = {
                "402 | {\"detail\":{\"status\":\"payment_required\"}} | QUOTA       | true",
                "401 | {\"detail\":{\"status\":\"quota_exceeded\"}}   | QUOTA       | true",
                "401 | {\"detail\":{\"status\":\"invalid_api_key\"}}  | UNAVAILABLE | true",
                "429 | {\"detail\":{\"status\":\"system_busy\"}}      | UNAVAILABLE | true",
                "503 | upstream down                                  | UNAVAILABLE | true",
                "200 | {\"token\":\"\"}                               | UNAVAILABLE | false"
            })
    void mapsTokenFailures(int status, String body, VoiceException.Code code, boolean refundable) {
        responder = exchange -> json(exchange, status, body);

        assertThatThrownBy(() -> client().sttToken()).isInstanceOfSatisfying(VoiceException.class, e -> {
            assertThat(e.code()).isEqualTo(code);
            assertThat(e.refundable()).isEqualTo(refundable);
        });
    }

    @Test
    void tokenTimesOutWhenNoAnswerComes() {
        responder = exchange -> {
            release.await(10, TimeUnit.SECONDS);
            json(exchange, 200, "{\"token\":\"late\"}");
        };

        assertThatThrownBy(() -> client().sttToken())
                .isInstanceOfSatisfying(
                        VoiceException.class, e -> assertThat(e.code()).isEqualTo(VoiceException.Code.TIMEOUT));
    }

    @Test
    void noTokenWithoutCredentialsAndNothingIsSent() {
        client = new ElevenLabsClient(properties(KEY, ""), RestClient.builder(), FAST);

        assertThatThrownBy(client::sttToken)
                .isInstanceOfSatisfying(
                        VoiceException.class, e -> assertThat(e.code()).isEqualTo(VoiceException.Code.UNAVAILABLE));
        assertThat(calls).isEmpty();
    }

    // Speech

    @Test
    void sendsTheSpeechRequestTheWayElevenLabsExpectsIt() throws IOException {
        responder = exchange -> audio(exchange, "req-4", new byte[] {1, 2, 3, 4});

        try (ElevenLabsClient.Speech speech = client().speak("Καλησπέρα.", List.of("req-1", "req-2", "req-3"))) {
            speech.audio().readAllBytes();
        }

        Call call = calls.getFirst();
        assertThat(call.method() + " " + call.path()).isEqualTo("POST /v1/text-to-speech/" + VOICE + "/stream");
        assertThat(call.query()).isEqualTo("output_format=pcm_24000");
        assertThat(call.headers().getFirst("xi-api-key")).isEqualTo(KEY);
        assertThat(call.headers().getFirst("Content-Type")).startsWith("application/json");
        assertThat(mapper.readTree(call.body())).isEqualTo(mapper.readTree("""
                        {"text": "Καλησπέρα.",
                         "model_id": "eleven_v4_turbo",
                         "language_code": "el",
                         "apply_text_normalization": "auto",
                         "voice_settings": {"stability": 0.5, "similarity_boost": 0.75, "style": 0.0,
                                            "speed": 1.0, "use_speaker_boost": true},
                         "previous_request_ids": ["req-1", "req-2", "req-3"]}
                        """));
    }

    @Test
    void leavesPreviousRequestIdsOutWhenThereAreNone() throws IOException {
        responder = exchange -> audio(exchange, "req-1", new byte[] {1});

        try (ElevenLabsClient.Speech speech = client().speak("Πρώτη πρόταση.", List.of())) {
            speech.audio().readAllBytes();
        }
        try (ElevenLabsClient.Speech speech = client.speak("Πρώτη πρόταση.", null)) {
            speech.audio().readAllBytes();
        }

        assertThat(calls).hasSize(2).allSatisfy(call -> {
            JsonNode body = mapper.readTree(call.body());
            assertThat(body.has("previous_request_ids")).isFalse();
            assertThat(body.get("text").asText()).isEqualTo("Πρώτη πρόταση.");
        });
    }

    @Test
    void refusesMoreThanThreePreviousRequestIdsWithoutSending() {
        assertThatThrownBy(() -> client().speak("Κείμενο.", List.of("a", "b", "c", "d")))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(calls).isEmpty();
    }

    @Test
    void streamsTheAudioWithTheUpstreamRequestId() throws IOException {
        byte[] pcm = new byte[20_000];
        for (int i = 0; i < pcm.length; i++) {
            pcm[i] = (byte) i;
        }
        responder = exchange -> audio(exchange, "req-42", pcm);

        try (ElevenLabsClient.Speech speech = client().speak("Κείμενο.", List.of())) {
            assertThat(speech.requestId()).isEqualTo("req-42");
            assertThat(speech.firstByteMillis()).isNotNegative();
            assertThat(speech.audio().readAllBytes()).isEqualTo(pcm);
        }
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            value = {
                "402 | {\"detail\":{\"status\":\"payment_required\"}}                         | QUOTA       | payment_required",
                "401 | {\"detail\":{\"status\":\"quota_exceeded\"}}                           | QUOTA       | quota_exceeded",
                "404 | {\"detail\":{\"status\":\"voice_not_found\",\"message\":\"no voice\"}} | UNAVAILABLE | voice_not_found",
                "400 | {\"detail\":{\"code\":\"voice_not_found\"}}                            | UNAVAILABLE | voice_not_found",
                "401 | {\"detail\":{\"status\":\"invalid_api_key\"}}                          | UNAVAILABLE | invalid_api_key",
                "429 | {\"detail\":{\"status\":\"too_many_concurrent_requests\"}}             | UNAVAILABLE | too_many_concurrent_requests",
                "500 | {\"detail\":\"internal\"}                                              | UNAVAILABLE | ''",
                "503 | upstream down                                                          | UNAVAILABLE | ''"
            })
    void mapsSpeechFailuresBeforeAnyAudio(int status, String body, VoiceException.Code code, String upstreamStatus) {
        responder = exchange -> json(exchange, status, body);

        // An error status means ElevenLabs made no audio, so nothing was charged.
        assertThatThrownBy(() -> client().speak("Κείμενο.", List.of()))
                .isInstanceOfSatisfying(VoiceException.class, e -> {
                    assertThat(e.code()).isEqualTo(code);
                    assertThat(e.upstreamStatus()).isEqualTo(upstreamStatus);
                    assertThat(e.refundable()).isTrue();
                });
    }

    @Test
    void anAnswerWithoutAudioIsUnavailable() {
        responder = exchange -> audio(exchange, "req-1", new byte[0]);

        // A 200 may have been charged even with no audio, so it is not given back.
        assertThatThrownBy(() -> client().speak("Κείμενο.", List.of()))
                .isInstanceOfSatisfying(VoiceException.class, e -> {
                    assertThat(e.code()).isEqualTo(VoiceException.Code.UNAVAILABLE);
                    assertThat(e.refundable()).isFalse();
                    assertThat(e.upstreamStatus()).isEmpty();
                });
    }

    @Test
    void timesOutWhenNoHeadersArriveInTime() {
        responder = exchange -> {
            release.await(10, TimeUnit.SECONDS);
            audio(exchange, "late", new byte[] {1});
        };

        assertTimesOutQuickly();
    }

    @Test
    void timesOutWhenHeadersArriveButNoAudioByte() {
        responder = exchange -> {
            exchange.getResponseHeaders().add("request-id", "req-1");
            exchange.sendResponseHeaders(200, 0);
            exchange.getResponseBody().flush();
            release.await(10, TimeUnit.SECONDS);
        };

        assertTimesOutQuickly();
    }

    @Test
    void cutsAStreamThatStallsPastItsLimitWithAnError() throws IOException {
        responder = exchange -> {
            exchange.sendResponseHeaders(200, 0);
            OutputStream out = exchange.getResponseBody();
            out.write(new byte[] {1, 2, 3});
            out.flush();
            release.await(10, TimeUnit.SECONDS);
        };

        try (ElevenLabsClient.Speech speech = client().speak("Κείμενο.", List.of())) {
            long start = System.nanoTime();
            InputStream audio = speech.audio();
            assertThat(audio.readNBytes(3)).containsExactly(1, 2, 3);
            assertThatThrownBy(audio::read).isInstanceOf(IOException.class);
            assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(5));
        }
    }

    @Test
    void speechIsUnavailableWhenTheServiceIsUnreachable() {
        stopServer();

        // No connection means no request, so nothing was charged.
        assertThatThrownBy(() -> client().speak("Κείμενο.", List.of()))
                .isInstanceOfSatisfying(VoiceException.class, e -> {
                    assertThat(e.code()).isEqualTo(VoiceException.Code.UNAVAILABLE);
                    assertThat(e.refundable()).isTrue();
                });
    }

    @Test
    void noSpeechWithoutCredentialsAndNothingIsSent() {
        client = new ElevenLabsClient(properties("", VOICE), RestClient.builder(), FAST);

        assertThatThrownBy(() -> client.speak("Κείμενο.", List.of()))
                .isInstanceOfSatisfying(VoiceException.class, e -> {
                    assertThat(e.code()).isEqualTo(VoiceException.Code.UNAVAILABLE);
                    assertThat(e.refundable()).isTrue();
                });
        assertThat(calls).isEmpty();
    }

    // Secrets

    @Test
    void failuresNeverCarryTheKeyOrTheVoiceId() {
        // ElevenLabs echoes the voice ID in this message; the client must not pass it on.
        responder = exchange -> json(
                exchange,
                404,
                "{\"detail\":{\"status\":\"voice_not_found\",\"message\":\"Voice " + VOICE + " with key " + KEY
                        + " was not found\"}}");
        Throwable notFound = catchThrowable(() -> client().speak("Κείμενο.", List.of()));
        Throwable token = catchThrowable(() -> client.sttToken());
        stopServer();
        // The URL of the failed request holds the voice ID.
        Throwable unreachable = catchThrowable(() -> client.speak("Κείμενο.", List.of()));

        for (Throwable failure : List.of(notFound, token, unreachable)) {
            assertThat(failure).isInstanceOf(VoiceException.class);
            for (Throwable t = failure; t != null; t = t.getCause()) {
                assertThat(String.valueOf(t)).doesNotContain(KEY).doesNotContain(VOICE);
            }
        }
    }

    private void assertTimesOutQuickly() {
        long start = System.nanoTime();
        // The request reached ElevenLabs and may be charged, so a timeout is never given back.
        assertThatThrownBy(() -> client().speak("Κείμενο.", List.of()))
                .isInstanceOfSatisfying(VoiceException.class, e -> {
                    assertThat(e.code()).isEqualTo(VoiceException.Code.TIMEOUT);
                    assertThat(e.refundable()).isFalse();
                });
        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(5));
    }

    private void stopServer() {
        if (!stopped) {
            stopped = true;
            server.stop(0);
        }
    }

    private ElevenLabsClient client() {
        client = new ElevenLabsClient(properties(KEY, VOICE), RestClient.builder(), FAST);
        return client;
    }

    private VoiceProperties properties(String key, String voice) {
        Map<String, String> values = new HashMap<>();
        values.put("app.voice.enabled", "true");
        values.put("app.voice.api-key", key);
        values.put("app.voice.voice-id", voice);
        values.put("app.voice.base-url", baseUrl);
        return new Binder(new MapConfigurationPropertySource(values))
                .bindOrCreate("app.voice", Bindable.of(VoiceProperties.class));
    }

    private static void json(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }

    /** Streams the audio in two chunks, as ElevenLabs does with a chunked body. */
    private static void audio(HttpExchange exchange, String requestId, byte[] pcm) throws IOException {
        exchange.getResponseHeaders().add("Content-Type", "application/octet-stream");
        exchange.getResponseHeaders().add("request-id", requestId);
        exchange.sendResponseHeaders(200, pcm.length == 0 ? -1 : 0);
        if (pcm.length == 0) {
            return;
        }
        try (OutputStream out = exchange.getResponseBody()) {
            int half = pcm.length / 2;
            out.write(pcm, 0, half);
            out.flush();
            out.write(pcm, half, pcm.length - half);
        }
    }
}
