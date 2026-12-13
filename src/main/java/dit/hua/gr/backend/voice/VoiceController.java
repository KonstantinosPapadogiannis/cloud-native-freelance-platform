package dit.hua.gr.backend.voice;

import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.RequestRateLimiter;
import dit.hua.gr.backend.voice.VoiceBudget.Outcome;
import dit.hua.gr.backend.voice.VoiceException.Code;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Voice mode for the users on the allowlist: its settings, single-use STT tokens and spoken sentences. Every refusal
 * comes before the first audio byte, as a problem detail with a {@code VOICE_*} code, and the browser goes on with
 * text. Logs hold metadata only: never text, audio, the key or the voice ID.
 *
 * <p>Checks run cheapest first: allowlist, availability, the request itself, the limit per minute, then the daily
 * limits and the reserve. A grant is given back when ElevenLabs certainly charged nothing. When ElevenLabs no longer
 * finds the voice, voice stays off until the backend restarts: there is no fallback voice.
 */
@RestController
@RequestMapping("/api/voice")
@ConditionalOnProperty(prefix = "app.voice", name = "enabled", havingValue = "true")
public class VoiceController {

    private static final Logger log = LoggerFactory.getLogger(VoiceController.class);

    private static final Set<String> PURPOSES = Set.of("answer", "card", "notice");
    private static final Pattern REQUEST_ID = Pattern.compile("[A-Za-z0-9._:-]{1,128}");
    private static final List<String> KEYTERMS = List.of("ErgoHub", "project", "passkey");
    private static final Duration TOKEN_LIFETIME = Duration.ofMinutes(15);
    private static final String COMMIT_STRATEGY = "vad";
    private static final double VAD_SILENCE_SECONDS = 0.7;
    private static final int STT_SAMPLE_RATE = 16_000;
    private static final int MAX_UTTERANCE_SECONDS = 60;
    private static final int TTS_SAMPLE_RATE = 24_000;
    private static final String TTS_FORMAT = "pcm_s16le";
    private static final int BYTES_PER_MILLI = TTS_SAMPLE_RATE * 2 / 1000;
    private static final int CHUNK_BYTES = 8_192;

    /** Dry-run silence lasts about as long as the text would take to say, within bounds that keep UI tests quick. */
    private static final int DRY_RUN_MILLIS_PER_CHAR = 50;

    private static final int DRY_RUN_MIN_MILLIS = 200;
    private static final int DRY_RUN_MAX_MILLIS = 5_000;

    private final VoiceProperties properties;
    private final ElevenLabsClient client;
    private final VoiceBudget budget;
    private final RequestRateLimiter tokenLimiter;
    private final RequestRateLimiter speechLimiter;
    private final Clock clock;
    private final String sttUrl;
    private final AtomicBoolean voiceMissing = new AtomicBoolean();

    public VoiceController(
            VoiceProperties properties,
            ElevenLabsClient client,
            VoiceBudget budget,
            @Qualifier("voiceSttTokenLimiter") RequestRateLimiter tokenLimiter,
            @Qualifier("voiceSpeechLimiter") RequestRateLimiter speechLimiter,
            Clock clock) {
        this.properties = properties;
        this.client = client;
        this.budget = budget;
        this.tokenLimiter = tokenLimiter;
        this.speechLimiter = speechLimiter;
        this.clock = clock;
        this.sttUrl = UriComponentsBuilder.fromUri(properties.baseUrl())
                .scheme("http".equalsIgnoreCase(properties.baseUrl().getScheme()) ? "ws" : "wss")
                .replacePath("/v1/speech-to-text/realtime")
                .replaceQuery(null)
                .build()
                .toUriString();
    }

    /** {@code {"enabled": false}} for anyone who cannot use voice right now, so the browser shows no microphone. */
    @GetMapping("/config")
    public VoiceConfigResponse config(@AuthenticationPrincipal User user) {
        if (user == null || !properties.allows(user.getUsername()) || !available()) {
            return VoiceConfigResponse.disabled();
        }
        VoiceProperties.Limits limits = properties.limits();
        return new VoiceConfigResponse(
                true,
                new VoiceConfigResponse.Stt(
                        properties.tts().languageCode(),
                        STT_SAMPLE_RATE,
                        MAX_UTTERANCE_SECONDS,
                        COMMIT_STRATEGY,
                        VAD_SILENCE_SECONDS),
                new VoiceConfigResponse.Tts(
                        TTS_FORMAT, TTS_SAMPLE_RATE, limits.maxCharsPerRequest(), limits.maxCharsPerAnswer()),
                new VoiceConfigResponse.Limits(budget.dailyCharsLeft(user.getId())));
    }

    /**
     * A single-use token for one realtime Scribe session of up to {@code limits.stt-session-seconds}, which the browser
     * opens itself. The whole session is charged up front and given back when no token comes.
     */
    @PostMapping("/stt-token")
    public ResponseEntity<SttTokenResponse> sttToken(@AuthenticationPrincipal User user) {
        requireAllowed(user);
        requireAvailable();
        int userId = user.getId();
        if (!tokenLimiter.tryAcquire(limiterKey(userId))) {
            throw refused("token", userId, Code.RATE_LIMITED, "token limit per minute");
        }
        if (properties.dryRun()) {
            log.info("Voice token user={} dryRun=true code=OK", userId);
            return ResponseEntity.ok()
                    .cacheControl(CacheControl.noStore())
                    .header("X-Voice-Dry-Run", "true")
                    .body(tokenResponse("dry-run-" + UUID.randomUUID()));
        }
        Outcome outcome = budget.trySttToken(userId);
        if (!outcome.granted()) {
            throw refused("token", userId, Code.BUDGET, outcome.name());
        }
        String token;
        try {
            token = client.sttToken();
        } catch (VoiceException e) {
            budget.refundSttToken(userId);
            log.info(
                    "Voice token user={} refunded=true code={}",
                    userId,
                    e.code().wireCode());
            throw e;
        }
        log.info("Voice token user={} credits={} code=OK", userId, sttCredits());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(tokenResponse(token));
    }

    /**
     * Speaks one sentence as PCM16 LE, 24 kHz, mono, streamed as it comes. If ElevenLabs drops the stream after the
     * first byte, the response is aborted rather than ended, so the browser treats the sentence as failed.
     */
    @PostMapping("/speech")
    public void speech(
            @AuthenticationPrincipal User user, @RequestBody SpeechRequest request, HttpServletResponse response)
            throws IOException {
        requireAllowed(user);
        requireAvailable();
        List<String> previous = validate(request);
        int userId = user.getId();
        String text = request.text();
        int chars = text.length();
        Sentence sentence = new Sentence(userId, request.purpose(), chars);
        if (!speechLimiter.tryAcquire(limiterKey(userId))) {
            throw sentence.refused(Code.RATE_LIMITED, "speech limit per minute");
        }
        if (properties.dryRun()) {
            speakSilence(sentence, response);
            return;
        }
        Outcome outcome = budget.trySpeech(userId, chars);
        if (!outcome.granted()) {
            throw sentence.refused(Code.BUDGET, outcome.name());
        }
        try (ElevenLabsClient.Speech speech = speak(sentence, text, previous)) {
            String requestId = REQUEST_ID.matcher(speech.requestId()).matches() ? speech.requestId() : "";
            startAudio(response, requestId, false);
            long start = System.nanoTime();
            Streamed streamed;
            try {
                streamed = copy(speech.audio(), response.getOutputStream());
            } catch (SpeechCut cut) {
                log.warn(
                        "Voice speech user={} purpose={} chars={} credits={} bytes={} requestId={} code=STREAM_CUT",
                        userId,
                        sentence.purpose(),
                        chars,
                        speechCredits(chars),
                        cut.bytes,
                        requestId);
                throw cut;
            }
            log.info(
                    "Voice speech user={} purpose={} chars={} credits={} bytes={} ttfbMs={} streamMs={} requestId={}"
                            + " code={}",
                    userId,
                    sentence.purpose(),
                    chars,
                    speechCredits(chars),
                    streamed.bytes(),
                    speech.firstByteMillis(),
                    Duration.ofNanos(System.nanoTime() - start).toMillis(),
                    requestId,
                    streamed.complete() ? "OK" : "CLIENT_GONE");
        }
    }

    @ExceptionHandler(VoiceException.class)
    ResponseEntity<ProblemDetail> refuse(VoiceException e) {
        Code code = e.code();
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(code.status(), detail(e));
        problem.setTitle(code.status().getReasonPhrase());
        problem.setProperty("code", code.wireCode());
        return ResponseEntity.status(code.status())
                .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .body(problem);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<ProblemDetail> unreadable(HttpMessageNotReadableException e) {
        return refuse(new VoiceException(Code.BAD_REQUEST, "The body must be a JSON object with text and purpose"));
    }

    /**
     * Audio has already gone out, so no problem detail can follow. Rethrown, the exception reaches the servlet
     * container, which closes the connection without ending the response; the global handler would write JSON into
     * the audio instead.
     */
    @ExceptionHandler(SpeechCut.class)
    void abort(SpeechCut cut) {
        throw cut;
    }

    private ElevenLabsClient.Speech speak(Sentence sentence, String text, List<String> previous) {
        try {
            return client.speak(text, previous);
        } catch (VoiceException e) {
            if (e.refundable()) {
                budget.refundSpeech(sentence.userId(), sentence.chars());
            }
            if ("voice_not_found".equals(e.upstreamStatus()) && voiceMissing.compareAndSet(false, true)) {
                log.error("ElevenLabs no longer finds the configured voice; voice is off until it is checked and the"
                        + " backend restarts");
            }
            log.info(
                    "Voice speech user={} purpose={} chars={} refunded={} code={}",
                    sentence.userId(),
                    sentence.purpose(),
                    sentence.chars(),
                    e.refundable(),
                    e.code().wireCode());
            throw e;
        }
    }

    private void speakSilence(Sentence sentence, HttpServletResponse response) throws IOException {
        int millis =
                Math.clamp((long) sentence.chars() * DRY_RUN_MILLIS_PER_CHAR, DRY_RUN_MIN_MILLIS, DRY_RUN_MAX_MILLIS);
        startAudio(response, "dry-run-" + UUID.randomUUID(), true);
        byte[] silence = new byte[CHUNK_BYTES];
        long left = (long) millis * BYTES_PER_MILLI;
        OutputStream out = response.getOutputStream();
        try {
            while (left > 0) {
                int n = (int) Math.min(silence.length, left);
                out.write(silence, 0, n);
                out.flush();
                left -= n;
            }
        } catch (IOException e) {
            log.debug("Voice dry-run speech user={}: the browser went away", sentence.userId());
            return;
        }
        log.info(
                "Voice speech user={} purpose={} chars={} dryRun=true code=OK",
                sentence.userId(),
                sentence.purpose(),
                sentence.chars());
    }

    private static void startAudio(HttpServletResponse response, String requestId, boolean dryRun) {
        response.setStatus(HttpServletResponse.SC_OK);
        response.setContentType(MediaType.APPLICATION_OCTET_STREAM_VALUE);
        response.setHeader("X-Voice-Format", TTS_FORMAT + "_" + TTS_SAMPLE_RATE);
        if (!requestId.isEmpty()) {
            response.setHeader("X-Voice-Request-Id", requestId);
        }
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        if (dryRun) {
            response.setHeader("X-Voice-Dry-Run", "true");
        }
    }

    /**
     * Copies the audio chunk by chunk, flushing each one. A failed write means the browser went away, as when the
     * user speaks over the voice; that ends the copy quietly and closes the upstream stream.
     */
    private static Streamed copy(InputStream audio, OutputStream out) {
        byte[] buffer = new byte[CHUNK_BYTES];
        long total = 0;
        while (true) {
            int n;
            try {
                n = audio.read(buffer);
            } catch (IOException e) {
                throw new SpeechCut(total);
            }
            if (n < 0) {
                return new Streamed(total, true);
            }
            try {
                out.write(buffer, 0, n);
                out.flush();
            } catch (IOException e) {
                return new Streamed(total, false);
            }
            total += n;
        }
    }

    private List<String> validate(SpeechRequest request) {
        String text = request.text();
        if (text == null || text.isBlank()) {
            throw badRequest("text is empty");
        }
        int max = properties.limits().maxCharsPerRequest();
        if (text.length() > max) {
            throw badRequest("text is longer than " + max + " characters");
        }
        if (request.purpose() == null || !PURPOSES.contains(request.purpose())) {
            throw badRequest("purpose must be answer, card or notice");
        }
        List<String> previous = request.previousRequestIds() == null ? List.of() : request.previousRequestIds();
        int allowed = properties.tts().previousRequests();
        if (previous.size() > allowed) {
            throw badRequest("at most " + allowed + " previous request IDs");
        }
        for (String id : previous) {
            if (id == null || !REQUEST_ID.matcher(id).matches()) {
                throw badRequest("a previous request ID is not valid");
            }
        }
        return List.copyOf(previous);
    }

    private void requireAllowed(User user) {
        if (user == null || !properties.allows(user.getUsername())) {
            throw new VoiceException(Code.NOT_ALLOWED, "Not on the voice allowlist");
        }
    }

    private void requireAvailable() {
        if (voiceMissing.get()) {
            throw new VoiceException(Code.UNAVAILABLE, "Voice is off: ElevenLabs no longer finds the voice");
        }
        if (!properties.dryRun() && !properties.hasCredentials()) {
            throw new VoiceException(Code.UNAVAILABLE, "Voice is off: key or voice ID missing");
        }
    }

    private boolean available() {
        return !voiceMissing.get() && (properties.dryRun() || properties.hasCredentials());
    }

    private SttTokenResponse tokenResponse(String token) {
        return new SttTokenResponse(
                token,
                clock.instant().plus(TOKEN_LIFETIME),
                sttUrl,
                new SttTokenResponse.Query(
                        properties.stt().model(),
                        properties.tts().languageCode(),
                        "pcm_" + STT_SAMPLE_RATE,
                        COMMIT_STRATEGY,
                        VAD_SILENCE_SECONDS,
                        false,
                        KEYTERMS));
    }

    private long speechCredits(int chars) {
        return (long) Math.ceil(chars * properties.ttsCreditMultiplier());
    }

    private long sttCredits() {
        return (long) Math.ceil(properties.limits().sttSessionSeconds() * properties.sttCreditsPerMinute() / 60.0);
    }

    private static VoiceException refused(String what, int userId, Code code, String reason) {
        log.info("Voice {} user={} reason={} code={}", what, userId, reason, code.wireCode());
        return new VoiceException(code, reason);
    }

    private static VoiceException badRequest(String message) {
        return new VoiceException(Code.BAD_REQUEST, message);
    }

    private static String limiterKey(int userId) {
        return "user:" + userId;
    }

    /** What the browser reads: the request checks say what was wrong; anything else says only what happened. */
    private static String detail(VoiceException e) {
        return switch (e.code()) {
            case BAD_REQUEST -> e.getMessage();
            case NOT_ALLOWED -> "Voice is not enabled for this account";
            case RATE_LIMITED -> "Too many voice requests; try again in a minute";
            case BUDGET -> "Voice has reached its limit for now";
            case QUOTA, UNAVAILABLE -> "Voice is unavailable";
            case TIMEOUT -> "Voice did not answer in time";
        };
    }

    /** The metadata of one sentence, for limits and logs. */
    private record Sentence(int userId, String purpose, int chars) {
        VoiceException refused(Code code, String reason) {
            log.info(
                    "Voice speech user={} purpose={} chars={} reason={} code={}",
                    userId,
                    purpose,
                    chars,
                    reason,
                    code.wireCode());
            return new VoiceException(code, reason);
        }
    }

    private record Streamed(long bytes, boolean complete) {}

    /**
     * ElevenLabs dropped the stream after audio had gone out. No cause and no stack trace: the cause names the
     * upstream URL, which holds the voice ID.
     */
    static final class SpeechCut extends RuntimeException {

        private final transient long bytes;

        SpeechCut(long bytes) {
            super("Speech stream cut upstream", null, false, false);
            this.bytes = bytes;
        }
    }
}
