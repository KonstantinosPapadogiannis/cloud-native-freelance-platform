package dit.hua.gr.backend.voice;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.SequenceInputStream;
import java.net.ConnectException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.OptionalLong;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * The only way the backend talks to ElevenLabs: the balance, single-use STT tokens and speech. The key goes in the
 * {@code xi-api-key} header and the voice ID in the speech URL; neither ever reaches a log, an exception or a response.
 *
 * <p>Speech is sent straight on the JDK client and not through {@link RestClient}: Spring's read timeout closes the body
 * once it runs out, even mid-stream, so it would also cut long sentences. Here the first byte has {@code firstByte}
 * and the rest of the stream {@code streamLimit}. Every failure comes before the first byte reaches the caller.
 */
public class ElevenLabsClient implements AutoCloseable {

    private static final Logger log = LoggerFactory.getLogger(ElevenLabsClient.class);
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String KEY_HEADER = "xi-api-key";
    private static final String OUTPUT_FORMAT = "pcm_24000";
    private static final int FIRST_CHUNK_BYTES = 8_192;
    private static final int MAX_ERROR_BYTES = 4_096;
    private static final Pattern SAFE_STATUS = Pattern.compile("[a-z0-9_]{1,64}");

    /**
     * Connect, a whole JSON call, the first audio byte, and the rest of the stream after it. 400 characters at the
     * slowest rate measured in P1 (17 ms each) stream in about 7.4 s.
     */
    record Timeouts(Duration connect, Duration read, Duration firstByte, Duration streamLimit) {
        static final Timeouts DEFAULT = new Timeouts(
                Duration.ofSeconds(3), Duration.ofSeconds(10), Duration.ofSeconds(5), Duration.ofSeconds(30));
    }

    private record Subscription(
            @JsonProperty("character_count") Long characterCount,
            @JsonProperty("character_limit") Long characterLimit) {}

    private record TokenAnswer(@JsonProperty("token") String token) {}

    private final VoiceProperties properties;
    private final Timeouts timeouts;
    private final HttpClient http;
    private final RestClient json;

    public ElevenLabsClient(VoiceProperties properties, RestClient.Builder builder) {
        this(properties, builder, Timeouts.DEFAULT);
    }

    ElevenLabsClient(VoiceProperties properties, RestClient.Builder builder, Timeouts timeouts) {
        this.properties = properties;
        this.timeouts = timeouts;
        this.http = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(timeouts.connect())
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(timeouts.read());
        this.json = builder.clone()
                .baseUrl(properties.baseUrl().toString())
                .requestFactory(factory)
                .build();
    }

    /** Credits left on the account, or nothing when they cannot be read; the budget then refuses everything. */
    public OptionalLong balance() {
        if (!properties.hasCredentials()) {
            return OptionalLong.empty();
        }
        try {
            Subscription answer = json.get()
                    .uri("/v1/user/subscription")
                    .header(KEY_HEADER, properties.apiKey())
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(Subscription.class);
            if (answer == null || answer.characterCount() == null || answer.characterLimit() == null) {
                log.warn("ElevenLabs balance: incomplete answer");
                return OptionalLong.empty();
            }
            return OptionalLong.of(answer.characterLimit() - answer.characterCount());
        } catch (RestClientException e) {
            log.warn("ElevenLabs balance unreadable: {}", e.getClass().getSimpleName());
            return OptionalLong.empty();
        }
    }

    /** A single-use token for one realtime Scribe session, which the browser opens itself. */
    public String sttToken() {
        requireCredentials("token");
        TokenAnswer answer;
        try {
            answer = json.post()
                    .uri(uri -> uri.path("/v1/single-use-token/realtime_scribe")
                            .queryParam(
                                    "max_session_duration_seconds",
                                    properties.limits().sttSessionSeconds())
                            .build())
                    .header(KEY_HEADER, properties.apiKey())
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .onStatus(HttpStatusCode::isError, (request, response) -> {
                        throw upstreamFailure("token", response.getStatusCode().value(), errorBody(response));
                    })
                    .body(TokenAnswer.class);
        } catch (RestClientException e) {
            throw transportFailure("token", e);
        }
        if (answer == null || answer.token() == null || answer.token().isBlank()) {
            log.warn("ElevenLabs token: empty answer");
            throw new VoiceException(VoiceException.Code.UNAVAILABLE, "ElevenLabs token: empty answer");
        }
        return answer.token();
    }

    /**
     * Speaks {@code text} with the configured voice as PCM 16-bit, 24 kHz, mono. {@code previousRequestIds} are the
     * request IDs of earlier sentences of the same answer, at most {@code tts.previous-requests}, so the voice carries
     * over; none is sent when there are none. The first chunk is read before returning, so a failure always comes as a
     * {@link VoiceException} before any audio. The caller closes the result.
     */
    public Speech speak(String text, List<String> previousRequestIds) {
        List<String> previous = previousRequestIds == null ? List.of() : List.copyOf(previousRequestIds);
        int allowed = properties.tts().previousRequests();
        if (previous.size() > allowed) {
            throw new IllegalArgumentException("At most " + allowed + " previous request IDs");
        }
        requireCredentials("speech");
        HttpRequest request = HttpRequest.newBuilder(speechUri())
                .timeout(timeouts.firstByte())
                .header(KEY_HEADER, properties.apiKey())
                .header("Content-Type", MediaType.APPLICATION_JSON_VALUE)
                .POST(HttpRequest.BodyPublishers.ofByteArray(speechBody(text, previous)))
                .build();

        long start = System.nanoTime();
        StreamDeadline deadline = new StreamDeadline(timeouts.firstByte());
        HttpResponse<InputStream> response;
        try {
            response = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
        } catch (IOException e) {
            deadline.close();
            throw transportFailure("speech", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            deadline.close();
            throw new VoiceException(VoiceException.Code.UNAVAILABLE, "ElevenLabs speech: interrupted");
        }

        InputStream body = response.body();
        deadline.attach(body);
        try {
            if (response.statusCode() / 100 != 2) {
                throw upstreamFailure("speech", response.statusCode(), readError(body));
            }
            byte[] first = new byte[FIRST_CHUNK_BYTES];
            int read = body.read(first);
            if (deadline.expired()) {
                throw timeout("speech");
            }
            if (read <= 0) {
                log.warn("ElevenLabs speech: no audio");
                throw new VoiceException(VoiceException.Code.UNAVAILABLE, "ElevenLabs speech: no audio");
            }
            long firstByteMillis = Duration.ofNanos(System.nanoTime() - start).toMillis();
            if (!deadline.extend(timeouts.streamLimit())) {
                throw timeout("speech");
            }
            InputStream audio = new SequenceInputStream(new ByteArrayInputStream(first, 0, read), body);
            String requestId = response.headers().firstValue("request-id").orElse("");
            return new Speech(requestId, firstByteMillis, audio, deadline);
        } catch (IOException e) {
            deadline.close();
            StreamDeadline.closeQuietly(body);
            throw deadline.expired() ? timeout("speech") : transportFailure("speech", e);
        } catch (RuntimeException e) {
            deadline.close();
            StreamDeadline.closeQuietly(body);
            throw e;
        }
    }

    /** Stops the connections; a stream still open ends with an error. */
    @Override
    public void close() {
        http.shutdownNow();
    }

    /** Audio being streamed. Once its time limit closes the body, a read throws instead of ending early. */
    public static final class Speech implements AutoCloseable {

        private final String requestId;
        private final long firstByteMillis;
        private final InputStream audio;
        private final StreamDeadline deadline;

        private Speech(String requestId, long firstByteMillis, InputStream audio, StreamDeadline deadline) {
            this.requestId = requestId;
            this.firstByteMillis = firstByteMillis;
            this.audio = audio;
            this.deadline = deadline;
        }

        /** The upstream request ID, for {@code previous_request_ids} of the next sentence; empty when none came. */
        public String requestId() {
            return requestId;
        }

        /** From sending the request to the first audio byte, for the log. */
        public long firstByteMillis() {
            return firstByteMillis;
        }

        public InputStream audio() {
            return audio;
        }

        @Override
        public void close() {
            deadline.close();
            StreamDeadline.closeQuietly(audio);
        }
    }

    private URI speechUri() {
        return UriComponentsBuilder.fromUri(properties.baseUrl())
                .path("/v1/text-to-speech/{voiceId}/stream")
                .queryParam("output_format", OUTPUT_FORMAT)
                .encode()
                .buildAndExpand(properties.voiceId())
                .toUri();
    }

    private byte[] speechBody(String text, List<String> previous) {
        VoiceProperties.Tts tts = properties.tts();
        Map<String, Object> settings = new LinkedHashMap<>();
        settings.put("stability", tts.stability());
        settings.put("similarity_boost", tts.similarity());
        settings.put("style", tts.style());
        settings.put("speed", tts.speed());
        settings.put("use_speaker_boost", tts.speakerBoost());
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("text", text);
        body.put("model_id", tts.model());
        body.put("language_code", tts.languageCode());
        body.put("apply_text_normalization", tts.textNormalization());
        body.put("voice_settings", settings);
        if (!previous.isEmpty()) {
            body.put("previous_request_ids", previous);
        }
        try {
            return MAPPER.writeValueAsBytes(body);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Speech body could not be written", e);
        }
    }

    private void requireCredentials(String operation) {
        if (!properties.hasCredentials()) {
            throw new VoiceException(
                    VoiceException.Code.UNAVAILABLE, "ElevenLabs " + operation + ": key or voice ID missing", true, "");
        }
    }

    /** 402 or a quota status is the account running out; anything else, voice_not_found included, is unavailable. */
    private static VoiceException upstreamFailure(String operation, int status, byte[] body) {
        String detail = detailStatus(body);
        VoiceException.Code code =
                status == 402 || detail.contains("quota") ? VoiceException.Code.QUOTA : VoiceException.Code.UNAVAILABLE;
        String message = "ElevenLabs " + operation + ": HTTP " + status + (detail.isEmpty() ? "" : " " + detail);
        log.warn("{} -> {}", message, code.wireCode());
        return new VoiceException(code, message, true, detail);
    }

    /**
     * The message of a failed call names its URL, so only the type of the failure is kept. Only a refused connection
     * is refundable: any other failure may come after the request was sent.
     */
    private static VoiceException transportFailure(String operation, Exception e) {
        boolean neverSent = false;
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof HttpTimeoutException) {
                return timeout(operation);
            }
            neverSent |= t instanceof ConnectException;
        }
        String message = "ElevenLabs " + operation + ": " + e.getClass().getSimpleName();
        log.warn("{} -> {}", message, VoiceException.Code.UNAVAILABLE.wireCode());
        return new VoiceException(VoiceException.Code.UNAVAILABLE, message, neverSent, "");
    }

    private static VoiceException timeout(String operation) {
        log.warn("ElevenLabs {}: timed out", operation);
        return new VoiceException(VoiceException.Code.TIMEOUT, "ElevenLabs " + operation + ": timed out");
    }

    /** The machine-readable status of an error, such as {@code voice_not_found}; never its message. */
    private static String detailStatus(byte[] body) {
        try {
            JsonNode detail = MAPPER.readTree(body).path("detail");
            String status = detail.path("status").asText("");
            if (status.isEmpty()) {
                status = detail.path("code").asText("");
            }
            return SAFE_STATUS.matcher(status).matches() ? status : "";
        } catch (IOException e) {
            return "";
        }
    }

    private static byte[] errorBody(ClientHttpResponse response) {
        try {
            return readError(response.getBody());
        } catch (IOException e) {
            return new byte[0];
        }
    }

    private static byte[] readError(InputStream body) {
        try {
            return body.readNBytes(MAX_ERROR_BYTES);
        } catch (IOException e) {
            return new byte[0];
        }
    }
}
