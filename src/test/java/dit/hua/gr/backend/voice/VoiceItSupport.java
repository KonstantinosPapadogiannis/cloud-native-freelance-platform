package dit.hua.gr.backend.voice;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;

/**
 * Voice ITs run against {@link ElevenLabsStub} with test-only credentials, so a call that slips through is counted
 * and never reaches ElevenLabs. Limiters and the budget live as long as the context, so every test starts on a new
 * day: their windows, the daily counters and the cached balance are then all fresh.
 */
@TestPropertySource(
        properties = {
            "app.voice.api-key=" + VoiceItSupport.KEY,
            "app.voice.voice-id=" + VoiceItSupport.VOICE,
            "app.voice.allowed-users=voice-alice, voice-bob"
        })
abstract class VoiceItSupport extends ApiTestBase {

    static final String KEY = "test-only-key-value";
    static final String VOICE = "test-only-voice-value";
    static final ElevenLabsStub STUB = ElevenLabsStub.start();

    /** 11:00 in Athens, far from midnight. */
    private static final Instant FIRST_DAY = Instant.parse("2030-01-01T09:00:00Z");

    private static final AtomicInteger DAY = new AtomicInteger();

    @DynamicPropertySource
    static void stub(DynamicPropertyRegistry registry) {
        registry.add("app.voice.base-url", STUB::baseUrl);
    }

    @BeforeEach
    void startANewDay() {
        clock.set(FIRST_DAY.plus(Duration.ofDays(DAY.incrementAndGet())));
        STUB.reset();
    }

    @AfterEach
    void releaseTheStub() {
        STUB.release();
    }

    /** A user on the allowlist; the same one across tests, since the allowlist names exact usernames. */
    protected User allowedUser(String username) {
        return users.findByUsername(username).orElseGet(() -> {
            User u = new User();
            u.setUsername(username);
            u.setEmail(username + "@example.test");
            u.setPassword("{noop}test-password");
            u.setRole(Role.FREELANCER);
            u.setVerified(true);
            return users.save(u);
        });
    }

    protected String alice() {
        return bearer(tokenFor(allowedUser("voice-alice")));
    }

    protected String outsider() {
        return bearer(tokenFor(createUser("voice-outsider", Role.FREELANCER, true)));
    }

    protected static String speech(String text) {
        return "{\"text\":\"" + text + "\",\"purpose\":\"answer\"}";
    }
}
