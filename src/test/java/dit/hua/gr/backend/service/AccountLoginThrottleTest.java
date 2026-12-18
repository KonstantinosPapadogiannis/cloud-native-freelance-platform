package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.support.MutableClock;
import java.time.Duration;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class AccountLoginThrottleTest {

    private MutableClock clock;
    private AccountLoginThrottle throttle;

    @BeforeEach
    void setUp() {
        clock = new MutableClock();
        clock.freeze();
        throttle = new AccountLoginThrottle(5, Duration.ofSeconds(30), Duration.ofMinutes(15), clock);
    }

    /** Every attempt is counted up front, so parallel guesses cannot all pass before the first failure is known. */
    private void attempts(String name, int times) {
        for (int i = 0; i < times; i++) {
            assertThat(throttle.tryAttempt(name)).as("attempt %d", i + 1).isEmpty();
        }
    }

    @Test
    void theFirstFiveAttemptsAndTheSixthAreNotDelayed() {
        attempts("anna", 6);
    }

    @Test
    void afterTheSixthAttemptTheAccountWaitsThirtySeconds() {
        attempts("anna", 6);

        assertThat(throttle.tryAttempt("anna")).contains(Duration.ofSeconds(30));
        clock.advance(Duration.ofSeconds(10));
        assertThat(throttle.tryAttempt("anna")).contains(Duration.ofSeconds(20));
    }

    @Test
    void aRefusedAttemptDuringTheWaitDoesNotCountOrExtendIt() {
        attempts("anna", 6);
        for (int i = 0; i < 50; i++) {
            assertThat(throttle.tryAttempt("anna")).isPresent();
        }

        clock.advance(Duration.ofSeconds(30));
        // The wait ended: one more attempt is allowed, and it opens the next, longer wait.
        assertThat(throttle.tryAttempt("anna")).isEmpty();
        assertThat(throttle.tryAttempt("anna")).contains(Duration.ofMinutes(1));
    }

    @Test
    void theWaitDoublesUpToTheCeiling() {
        attempts("anna", 6);
        long[] expectedSeconds = {30, 60, 120, 240, 480, 900, 900, 900};

        for (long expected : expectedSeconds) {
            assertThat(throttle.tryAttempt("anna")).contains(Duration.ofSeconds(expected));
            clock.advance(Duration.ofSeconds(expected));
            assertThat(throttle.tryAttempt("anna")).isEmpty();
        }
    }

    @Test
    void aSuccessfulSignInStartsTheCountAgain() {
        attempts("anna", 5);
        throttle.succeeded("anna");

        attempts("anna", 6);
        assertThat(throttle.tryAttempt("anna")).isPresent();
        throttle.succeeded("anna");
        attempts("anna", 6);
    }

    @Test
    void aQuietStretchAfterTheLastWaitForgetsTheFailures() {
        attempts("anna", 6);
        assertThat(throttle.tryAttempt("anna")).contains(Duration.ofSeconds(30));

        clock.advance(Duration.ofSeconds(30)); // the wait ends
        clock.advance(Duration.ofMinutes(15)); // then 15 quiet minutes
        clock.advance(Duration.ofSeconds(1));

        attempts("anna", 6);
    }

    @Test
    void oneFailureADayNeverReachesTheLimit() {
        for (int day = 0; day < 20; day++) {
            attempts("anna", 1);
            clock.advance(Duration.ofDays(1));
        }
    }

    @Test
    void anUnknownNameIsCountedLikeAKnownOne() {
        attempts("ghost", 6);

        Optional<Duration> ghost = throttle.tryAttempt("ghost");
        attempts("real", 6);

        assertThat(ghost).contains(Duration.ofSeconds(30));
        assertThat(throttle.tryAttempt("real")).isEqualTo(ghost);
    }

    @Test
    void accountsAreCountedSeparately() {
        attempts("anna", 6);
        assertThat(throttle.tryAttempt("anna")).isPresent();

        attempts("nikos", 6);
    }

    @Test
    void aNameThatDiffersOnlyInCaseIsAnotherAccount() {
        // Usernames are case sensitive in the database, so the counters are too.
        attempts("Anna", 6);
        assertThat(throttle.tryAttempt("Anna")).isPresent();

        attempts("anna", 6);
    }

    @Test
    void sprayingManyNamesKeepsTheMapBoundedAndKeepsAnActiveWait() {
        AccountLoginThrottle small =
                new AccountLoginThrottle(5, Duration.ofSeconds(30), Duration.ofMinutes(15), clock, 100);
        for (int i = 0; i < 6; i++) {
            small.tryAttempt("victim");
        }
        assertThat(small.tryAttempt("victim")).isPresent();

        for (int i = 0; i < 1_000; i++) {
            clock.advance(Duration.ofMillis(1));
            small.tryAttempt("random-" + i);
        }

        assertThat(small.size()).isLessThanOrEqualTo(100);
        assertThat(small.tryAttempt("victim")).isPresent();
    }

    @Test
    void anOverlongNameDoesNotGrowTheKey() {
        String huge = "x".repeat(100_000);
        attempts(huge, 6);
        assertThat(throttle.tryAttempt(huge)).isPresent();
        assertThat(throttle.longestKey()).isLessThanOrEqualTo(255);
    }
}
