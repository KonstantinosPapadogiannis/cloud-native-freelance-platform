package dit.hua.gr.backend.voice;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import dit.hua.gr.backend.service.RequestRateLimiter;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.annotation.UserConfigurations;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.bind.PropertySourcesPlaceholdersResolver;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.boot.env.PropertiesPropertySourceLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;

class VoiceConfigTest {

    private static final String SECRET_KEY = "test-only-key-value";
    private static final String SECRET_VOICE = "test-only-voice-value";

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withConfiguration(UserConfigurations.of(VoiceConfig.class))
            .withBean(Clock.class, () -> Clock.fixed(Instant.parse("2026-12-13T10:00:00Z"), ZoneOffset.UTC));

    @Test
    void loadsNothingByDefault() {
        runner.run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context).doesNotHaveBean(VoiceProperties.class);
            assertThat(context).doesNotHaveBean(VoiceBudget.class);
            assertThat(context).doesNotHaveBean(ElevenLabsClient.class);
            assertThat(context).doesNotHaveBean(RequestRateLimiter.class);
        });
    }

    @Test
    void loadsNothingWhenSwitchedOff() {
        runner.withPropertyValues("app.voice.enabled=false").run(context -> {
            assertThat(context).doesNotHaveBean(VoiceProperties.class);
            assertThat(context).doesNotHaveBean(VoiceBudget.class);
            assertThat(context).doesNotHaveBean(ElevenLabsClient.class);
            assertThat(context).doesNotHaveBean(RequestRateLimiter.class);
        });
    }

    @Test
    void loadsTheClientTheBudgetAndBothLimitersWhenSwitchedOn() {
        runner.withPropertyValues("app.voice.enabled=true").run(context -> {
            assertThat(context).hasSingleBean(VoiceProperties.class);
            assertThat(context).hasSingleBean(VoiceBudget.class);
            assertThat(context).hasSingleBean(ElevenLabsClient.class);
            assertThat(context)
                    .getBeans(RequestRateLimiter.class)
                    .containsOnlyKeys("voiceSttTokenLimiter", "voiceSpeechLimiter");
        });
    }

    @Test
    void startsWithoutKeyOrVoiceId() {
        runner.withPropertyValues("app.voice.enabled=true").run(context -> {
            assertThat(context).hasNotFailed();
            assertThat(context.getBean(VoiceProperties.class).hasCredentials()).isFalse();
        });
    }

    @Test
    void limitersAllowTheConfiguredRequestsPerMinute() {
        runner.withPropertyValues(
                        "app.voice.enabled=true",
                        "app.voice.limits.stt-tokens-per-minute=2",
                        "app.voice.limits.tts-requests-per-minute=3")
                .run(context -> {
                    RequestRateLimiter stt = context.getBean("voiceSttTokenLimiter", RequestRateLimiter.class);
                    RequestRateLimiter speech = context.getBean("voiceSpeechLimiter", RequestRateLimiter.class);

                    assertThat(acquired(stt, 5)).isEqualTo(2);
                    assertThat(acquired(speech, 5)).isEqualTo(3);
                });
    }

    @Test
    void budgetReadsTheBalanceThroughTheClient() throws IOException {
        List<String> requests = new CopyOnWriteArrayList<>();
        HttpServer stub = subscriptionStub(requests, "{\"character_count\":795,\"character_limit\":40000}");
        try {
            runner.withPropertyValues(
                            "app.voice.enabled=true",
                            "app.voice.api-key=" + SECRET_KEY,
                            "app.voice.voice-id=" + SECRET_VOICE,
                            "app.voice.base-url=http://127.0.0.1:"
                                    + stub.getAddress().getPort())
                    .run(context -> {
                        VoiceBudget budget = context.getBean(VoiceBudget.class);

                        assertThat(budget.trySpeech(1, 10)).isEqualTo(VoiceBudget.Outcome.GRANTED);
                        assertThat(budget.trySpeech(1, 10)).isEqualTo(VoiceBudget.Outcome.GRANTED);
                    });
        } finally {
            stub.stop(0);
        }
        // Read once, then kept for the cache TTL.
        assertThat(requests).containsExactly("GET /v1/user/subscription " + SECRET_KEY);
    }

    @Test
    void budgetFailsClosedWithoutKeyOrVoiceIdAndAsksNothing() throws IOException {
        List<String> requests = new CopyOnWriteArrayList<>();
        HttpServer stub = subscriptionStub(requests, "{\"character_count\":0,\"character_limit\":40000}");
        try {
            runner.withPropertyValues(
                            "app.voice.enabled=true",
                            "app.voice.base-url=http://127.0.0.1:"
                                    + stub.getAddress().getPort())
                    .run(context -> assertThat(
                                    context.getBean(VoiceBudget.class).trySpeech(1, 10))
                            .isEqualTo(VoiceBudget.Outcome.BALANCE_UNREADABLE));
        } finally {
            stub.stop(0);
        }
        assertThat(requests).isEmpty();
    }

    private static HttpServer subscriptionStub(List<String> requests, String answer) throws IOException {
        HttpServer stub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        stub.createContext("/", exchange -> {
            requests.add(
                    exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath() + " "
                            + exchange.getRequestHeaders().getFirst("xi-api-key"));
            byte[] body = answer.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        stub.start();
        return stub;
    }

    @Test
    void defaultsAreTheSettingsChosenInP1() {
        VoiceProperties p = bind(Map.of());

        assertThat(p.enabled()).isFalse();
        assertThat(p.allowedUsers()).isEmpty();
        assertThat(p.apiKey()).isEmpty();
        assertThat(p.voiceId()).isEmpty();
        assertThat(p.baseUrl()).isEqualTo(URI.create("https://api.elevenlabs.io"));
        assertThat(p.dryRun()).isFalse();
        assertThat(p.minReserveCredits()).isEqualTo(10_000);
        assertThat(p.ttsCreditMultiplier()).isEqualTo(1.0);
        assertThat(p.sttCreditsPerMinute()).isEqualTo(24);
        assertThat(p.balanceCacheTtl()).isEqualTo(Duration.ofMinutes(5));
        assertThat(p.balanceSettleWindow()).isEqualTo(Duration.ofMinutes(15));

        assertThat(p.limits().maxCharsPerRequest()).isEqualTo(400);
        assertThat(p.limits().maxCharsPerAnswer()).isEqualTo(1_200);
        assertThat(p.limits().dailyCharsPerUser()).isEqualTo(2_000);
        assertThat(p.limits().dailyCharsTotal()).isEqualTo(6_000);
        assertThat(p.limits().sttTokensPerMinute()).isEqualTo(6);
        assertThat(p.limits().ttsRequestsPerMinute()).isEqualTo(30);
        assertThat(p.limits().sttSessionSeconds()).isEqualTo(90);

        assertThat(p.tts().model()).isEqualTo("eleven_v4_turbo");
        assertThat(p.tts().languageCode()).isEqualTo("el");
        assertThat(p.tts().textNormalization()).isEqualTo("auto");
        assertThat(p.tts().stability()).isEqualTo(0.5);
        assertThat(p.tts().similarity()).isEqualTo(0.75);
        assertThat(p.tts().style()).isEqualTo(0.0);
        assertThat(p.tts().speed()).isEqualTo(1.0);
        assertThat(p.tts().speakerBoost()).isTrue();
        assertThat(p.tts().previousRequests()).isEqualTo(3);

        assertThat(p.stt().model()).isEqualTo("scribe_v2_realtime");
    }

    @Test
    void applicationPropertiesKeepsVoiceOffWithTheSameDefaults() throws IOException {
        PropertySource<?> file = new PropertiesPropertySourceLoader()
                .load("application", new ClassPathResource("application.properties"))
                .get(0);
        assertThat(file.getProperty("app.voice.enabled")).hasToString("false");
        assertThat(file.getProperty("app.voice.api-key")).hasToString("${ELEVENLABS_API_KEY:}");
        assertThat(file.getProperty("app.voice.voice-id")).hasToString("${ELEVENLABS_VOICE_ID:}");
        assertThat(file.getProperty("app.voice.allowed-users")).hasToString("${APP_VOICE_ALLOWED_USERS:}");

        VoiceProperties fromFile = new Binder(
                        ConfigurationPropertySources.from(file), new PropertySourcesPlaceholdersResolver(List.of(file)))
                .bindOrCreate("app.voice", Bindable.of(VoiceProperties.class));

        assertThat(fromFile).isEqualTo(bind(Map.of()));
    }

    @Test
    void allowsOnlyListedUsernames() {
        VoiceProperties p = bind(Map.of("app.voice.allowed-users", "admin, freelancer.one"));

        assertThat(p.allows("admin")).isTrue();
        assertThat(p.allows("freelancer.one")).isTrue();
        assertThat(p.allows("Admin")).isFalse();
        assertThat(p.allows("client")).isFalse();
        assertThat(p.allows("")).isFalse();
        assertThat(p.allows(null)).isFalse();
    }

    @Test
    void anEmptyAllowlistAllowsNobody() {
        VoiceProperties p = bind(Map.of("app.voice.allowed-users", ""));

        assertThat(p.allows("admin")).isFalse();
        assertThat(p.allows("")).isFalse();
    }

    @Test
    void needsBothKeyAndVoiceId() {
        assertThat(bind(Map.of("app.voice.api-key", SECRET_KEY)).hasCredentials())
                .isFalse();
        assertThat(bind(Map.of("app.voice.voice-id", SECRET_VOICE)).hasCredentials())
                .isFalse();
        assertThat(bind(Map.of("app.voice.api-key", " ", "app.voice.voice-id", SECRET_VOICE))
                        .hasCredentials())
                .isFalse();
        assertThat(bind(Map.of("app.voice.api-key", SECRET_KEY, "app.voice.voice-id", SECRET_VOICE))
                        .hasCredentials())
                .isTrue();
    }

    @Test
    void neverPrintsTheKeyOrTheVoiceId() {
        VoiceProperties p = bind(Map.of(
                "app.voice.enabled", "true",
                "app.voice.api-key", SECRET_KEY,
                "app.voice.voice-id", SECRET_VOICE));

        assertThat(p.toString())
                .doesNotContain(SECRET_KEY)
                .doesNotContain(SECRET_VOICE)
                .contains("enabled=true");
    }

    private static VoiceProperties bind(Map<String, String> values) {
        return new Binder(new MapConfigurationPropertySource(values))
                .bindOrCreate("app.voice", Bindable.of(VoiceProperties.class));
    }

    private static int acquired(RequestRateLimiter limiter, int attempts) {
        int granted = 0;
        for (int i = 0; i < attempts; i++) {
            if (limiter.tryAcquire("user-1")) {
                granted++;
            }
        }
        return granted;
    }
}
