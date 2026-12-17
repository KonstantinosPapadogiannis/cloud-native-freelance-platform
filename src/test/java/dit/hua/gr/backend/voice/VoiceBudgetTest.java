package dit.hua.gr.backend.voice;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.support.MutableClock;
import dit.hua.gr.backend.voice.VoiceBudget.Outcome;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.OptionalLong;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;

class VoiceBudgetTest {

    private static final int ALICE = 1;
    private static final int BOB = 2;
    private static final int CAROL = 3;

    /** 23:59:59 in Athens (UTC+2 in winter). */
    private static final Instant BEFORE_ATHENS_MIDNIGHT = Instant.parse("2026-12-13T21:59:59Z");

    private final MutableClock clock = new MutableClock();
    private final AtomicLong balance = new AtomicLong(40_000);
    private final AtomicInteger balanceReads = new AtomicInteger();
    private final Map<String, String> settings = new HashMap<>();

    private Supplier<OptionalLong> source = () -> {
        balanceReads.incrementAndGet();
        return OptionalLong.of(balance.get());
    };

    @BeforeEach
    void freeze() {
        clock.set(Instant.parse("2026-12-13T10:00:00Z"));
    }

    @Test
    void grantsSpeechWithinTheLimitsAndCountsItAgainstTheDay() {
        VoiceBudget budget = budget();

        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);

        assertThat(budget.dailyCharsLeft(ALICE)).isEqualTo(1_600);
        assertThat(budget.dailyCharsLeft(BOB)).isEqualTo(2_000);
    }

    @Test
    void refusesSpeechPastTheUserDailyLimitWithoutCountingIt() {
        VoiceBudget budget = budget();
        for (int i = 0; i < 5; i++) {
            assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);
        }

        assertThat(budget.trySpeech(ALICE, 1)).isEqualTo(Outcome.USER_DAILY_LIMIT);
        assertThat(budget.dailyCharsLeft(ALICE)).isZero();
        assertThat(budget.trySpeech(BOB, 400)).isEqualTo(Outcome.GRANTED);
    }

    @Test
    void refusesARequestLargerThanWhatIsLeftForTheUser() {
        VoiceBudget budget = budget();
        budget.trySpeech(ALICE, 400);
        budget.trySpeech(ALICE, 400);
        budget.trySpeech(ALICE, 400);
        budget.trySpeech(ALICE, 400);
        budget.trySpeech(ALICE, 300);

        assertThat(budget.trySpeech(ALICE, 101)).isEqualTo(Outcome.USER_DAILY_LIMIT);
        assertThat(budget.trySpeech(ALICE, 100)).isEqualTo(Outcome.GRANTED);
    }

    @Test
    void refusesSpeechPastTheTotalDailyLimitAcrossUsers() {
        settings.put("app.voice.limits.daily-chars-per-user", "2000");
        settings.put("app.voice.limits.daily-chars-total", "3000");
        VoiceBudget budget = budget();
        for (int i = 0; i < 5; i++) {
            budget.trySpeech(ALICE, 400);
        }
        budget.trySpeech(BOB, 400);
        budget.trySpeech(BOB, 400);

        assertThat(budget.trySpeech(CAROL, 201)).isEqualTo(Outcome.TOTAL_DAILY_LIMIT);
        assertThat(budget.dailyCharsLeft(CAROL)).isEqualTo(200);
        assertThat(budget.trySpeech(CAROL, 200)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.dailyCharsLeft(CAROL)).isZero();
    }

    @Test
    void resetsTheDayAtMidnightInAthens() {
        clock.set(BEFORE_ATHENS_MIDNIGHT);
        VoiceBudget budget = budget();
        for (int i = 0; i < 5; i++) {
            budget.trySpeech(ALICE, 400);
        }
        assertThat(budget.trySpeech(ALICE, 1)).isEqualTo(Outcome.USER_DAILY_LIMIT);

        clock.advance(Duration.ofSeconds(1));

        assertThat(budget.dailyCharsLeft(ALICE)).isEqualTo(2_000);
        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);
    }

    @Test
    void doesNotResetTheDayAtMidnightUtc() {
        clock.set(Instant.parse("2026-12-13T22:00:01Z"));
        VoiceBudget budget = budget();
        for (int i = 0; i < 5; i++) {
            budget.trySpeech(ALICE, 400);
        }

        clock.set(Instant.parse("2026-12-14T00:00:01Z"));

        assertThat(budget.dailyCharsLeft(ALICE)).isZero();
        assertThat(budget.trySpeech(ALICE, 1)).isEqualTo(Outcome.USER_DAILY_LIMIT);
    }

    @Test
    void refusesSpeechThatWouldTakeTheBalanceBelowTheReserve() {
        balance.set(10_500);
        VoiceBudget budget = budget();

        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySpeech(ALICE, 101)).isEqualTo(Outcome.LOW_RESERVE);
        assertThat(budget.trySpeech(ALICE, 100)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.dailyCharsLeft(ALICE)).isEqualTo(1_500);
    }

    @Test
    void chargesSpeechByTheCreditMultiplier() {
        balance.set(10_300);
        settings.put("app.voice.tts-credit-multiplier", "0.5");
        VoiceBudget halfRate = budget();
        assertThat(halfRate.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);
        assertThat(halfRate.trySpeech(ALICE, 200)).isEqualTo(Outcome.GRANTED);
        assertThat(halfRate.trySpeech(ALICE, 2)).isEqualTo(Outcome.LOW_RESERVE);

        settings.put("app.voice.tts-credit-multiplier", "1.0");
        assertThat(budget().trySpeech(ALICE, 400)).isEqualTo(Outcome.LOW_RESERVE);
    }

    @Test
    void roundsPartialCreditsUp() {
        balance.set(10_001);
        settings.put("app.voice.tts-credit-multiplier", "0.5");
        VoiceBudget budget = budget();

        assertThat(budget.trySpeech(ALICE, 3)).isEqualTo(Outcome.LOW_RESERVE);
        assertThat(budget.trySpeech(ALICE, 2)).isEqualTo(Outcome.GRANTED);
    }

    @Test
    void failsClosedWhenTheBalanceCannotBeRead() {
        source = OptionalLong::empty;
        VoiceBudget budget = budget();

        assertThat(budget.trySpeech(ALICE, 10)).isEqualTo(Outcome.BALANCE_UNREADABLE);
        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.BALANCE_UNREADABLE);
        assertThat(budget.dailyCharsLeft(ALICE)).isEqualTo(2_000);
    }

    @Test
    void failsClosedWhenReadingTheBalanceThrows() {
        source = () -> {
            throw new IllegalStateException("upstream down");
        };

        assertThat(budget().trySpeech(ALICE, 10)).isEqualTo(Outcome.BALANCE_UNREADABLE);
    }

    @Test
    void readsTheBalanceOncePerCacheWindowAndSubtractsWhatWasChargedSince() {
        balance.set(10_800);
        VoiceBudget budget = budget();
        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySpeech(ALICE, 1)).isEqualTo(Outcome.LOW_RESERVE);
        assertThat(balanceReads).hasValue(1);

        balance.set(11_200);
        clock.advance(Duration.ofMinutes(5).plusSeconds(1));

        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);
        assertThat(balanceReads).hasValue(2);
    }

    @Test
    void keepsSubtractingChargesTheBalanceMayNotShowYet() {
        // ElevenLabs updates the balance late, so a fresh read may still miss what was just spoken.
        balance.set(11_000);
        VoiceBudget budget = budget();
        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);

        clock.advance(Duration.ofMinutes(5).plusSeconds(1));

        assertThat(budget.trySpeech(BOB, 201)).isEqualTo(Outcome.LOW_RESERVE);
        assertThat(budget.trySpeech(BOB, 200)).isEqualTo(Outcome.GRANTED);
        assertThat(balanceReads).hasValue(2);
    }

    @Test
    void trustsTheBalanceForChargesOlderThanTheSettleWindow() {
        balance.set(10_800);
        VoiceBudget budget = budget();
        budget.trySpeech(ALICE, 400);
        budget.trySpeech(ALICE, 400);
        assertThat(budget.trySpeech(BOB, 1)).isEqualTo(Outcome.LOW_RESERVE);

        balance.set(10_400);
        clock.advance(Duration.ofMinutes(15));

        assertThat(budget.trySpeech(BOB, 400)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySpeech(BOB, 1)).isEqualTo(Outcome.LOW_RESERVE);
    }

    @Test
    void aZeroSettleWindowTrustsEveryFreshRead() {
        settings.put("app.voice.balance-settle-window", "PT0S");
        balance.set(11_000);
        VoiceBudget budget = budget();
        budget.trySpeech(ALICE, 400);
        budget.trySpeech(ALICE, 400);

        clock.advance(Duration.ofMinutes(5).plusSeconds(1));

        assertThat(budget.trySpeech(BOB, 1_000)).isEqualTo(Outcome.GRANTED);
    }

    @Test
    void aRefundGivesBackTheCharactersAndTheCredits() {
        balance.set(10_400);
        VoiceBudget budget = budget();
        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySpeech(BOB, 1)).isEqualTo(Outcome.LOW_RESERVE);

        budget.refundSpeech(ALICE, 400);

        assertThat(budget.dailyCharsLeft(ALICE)).isEqualTo(2_000);
        assertThat(budget.trySpeech(BOB, 400)).isEqualTo(Outcome.GRANTED);
    }

    @Test
    void aRefundIsGivenOnlyOnceAndOnlyForAMatchingCharge() {
        VoiceBudget budget = budget();
        budget.trySpeech(ALICE, 400);

        budget.refundSpeech(ALICE, 300);
        budget.refundSpeech(BOB, 400);
        budget.refundSttToken(ALICE);
        assertThat(budget.dailyCharsLeft(ALICE)).isEqualTo(1_600);

        budget.refundSpeech(ALICE, 400);
        budget.refundSpeech(ALICE, 400);
        assertThat(budget.dailyCharsLeft(ALICE)).isEqualTo(2_000);
    }

    @Test
    void aRefundAfterMidnightLeavesTheNewDayAlone() {
        settings.put("app.voice.limits.daily-chars-per-user", "400");
        balance.set(10_400);
        clock.set(BEFORE_ATHENS_MIDNIGHT);
        VoiceBudget budget = budget();
        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);

        clock.advance(Duration.ofSeconds(2));
        budget.refundSpeech(ALICE, 400);

        assertThat(budget.dailyCharsLeft(ALICE)).isEqualTo(400);
        assertThat(budget.trySpeech(ALICE, 400)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.dailyCharsLeft(ALICE)).isZero();
    }

    @Test
    void anSttTokenRefundGivesBackItsCredits() {
        balance.set(10_036);
        VoiceBudget budget = budget();
        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.LOW_RESERVE);

        budget.refundSttToken(ALICE);

        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.GRANTED);
    }

    @Test
    void failsClosedWhenACachedBalanceExpiresAndTheRefreshFails() {
        AtomicInteger calls = new AtomicInteger();
        source = () -> calls.getAndIncrement() == 0 ? OptionalLong.of(40_000) : OptionalLong.empty();
        VoiceBudget budget = budget();
        assertThat(budget.trySpeech(ALICE, 10)).isEqualTo(Outcome.GRANTED);

        clock.advance(Duration.ofMinutes(6));

        assertThat(budget.trySpeech(ALICE, 10)).isEqualTo(Outcome.BALANCE_UNREADABLE);
    }

    @Test
    void chargesAnSttTokenForAWholeSessionAtTheConfiguredRate() {
        balance.set(10_072);
        settings.put("app.voice.stt-credits-per-minute", "24");
        settings.put("app.voice.limits.stt-session-seconds", "90");
        VoiceBudget budget = budget();

        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.LOW_RESERVE);
        assertThat(budget.dailyCharsLeft(ALICE)).isEqualTo(2_000);
    }

    @Test
    void refusesAnSttTokenOnceTheDayIsUsedUp() {
        settings.put("app.voice.limits.daily-chars-per-user", "400");
        settings.put("app.voice.limits.daily-chars-total", "800");
        VoiceBudget budget = budget();
        budget.trySpeech(ALICE, 400);

        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.USER_DAILY_LIMIT);
        assertThat(budget.trySttToken(BOB)).isEqualTo(Outcome.GRANTED);

        budget.trySpeech(BOB, 400);

        assertThat(budget.trySttToken(CAROL)).isEqualTo(Outcome.TOTAL_DAILY_LIMIT);
    }

    @Test
    void refusesSttTokensPastTheUserDailyLimit() {
        settings.put("app.voice.limits.daily-stt-tokens-per-user", "2");
        VoiceBudget budget = budget();
        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.GRANTED);

        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.USER_DAILY_LIMIT);
        assertThat(budget.trySttToken(BOB)).isEqualTo(Outcome.GRANTED);
    }

    @Test
    void allowsAHundredSttTokensADayByDefault() {
        balance.set(1_000_000);
        VoiceBudget budget = budget();
        for (int i = 0; i < 100; i++) {
            assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.GRANTED);
        }

        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.USER_DAILY_LIMIT);
    }

    @Test
    void anSttTokenRefundGivesBackItsPlaceInTheDay() {
        settings.put("app.voice.limits.daily-stt-tokens-per-user", "1");
        VoiceBudget budget = budget();
        budget.trySttToken(ALICE);

        budget.refundSttToken(ALICE);

        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.GRANTED);
        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.USER_DAILY_LIMIT);
    }

    @Test
    void resetsSttTokensAtMidnightInAthens() {
        settings.put("app.voice.limits.daily-stt-tokens-per-user", "1");
        clock.set(BEFORE_ATHENS_MIDNIGHT);
        VoiceBudget budget = budget();
        budget.trySttToken(ALICE);
        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.USER_DAILY_LIMIT);

        clock.advance(Duration.ofSeconds(1));

        assertThat(budget.trySttToken(ALICE)).isEqualTo(Outcome.GRANTED);
    }

    @Test
    void aSlowBalanceReadHoldsUpOnlyThoseWhoNeedTheBalance() throws Exception {
        CountDownLatch reading = new CountDownLatch(1);
        CountDownLatch answer = new CountDownLatch(1);
        source = () -> {
            reading.countDown();
            await(answer);
            return OptionalLong.of(40_000);
        };
        VoiceBudget budget = budget();
        ExecutorService threads = Executors.newFixedThreadPool(2);
        try {
            Future<Outcome> first = threads.submit(() -> budget.trySpeech(ALICE, 400));
            assertThat(reading.await(5, TimeUnit.SECONDS)).isTrue();

            // The settings screen asks only for what is left today, which needs no call to ElevenLabs.
            Future<Integer> left = threads.submit(() -> budget.dailyCharsLeft(BOB));

            assertThat(left.get(5, TimeUnit.SECONDS)).isEqualTo(2_000);
            answer.countDown();
            assertThat(first.get(5, TimeUnit.SECONDS)).isEqualTo(Outcome.GRANTED);
        } finally {
            answer.countDown();
            threads.shutdownNow();
        }
    }

    @Test
    void requestsThatArriveDuringAReadShareItsResult() throws Exception {
        CountDownLatch reading = new CountDownLatch(1);
        CountDownLatch answer = new CountDownLatch(1);
        source = () -> {
            balanceReads.incrementAndGet();
            reading.countDown();
            await(answer);
            return OptionalLong.of(10_400);
        };
        VoiceBudget budget = budget();
        ExecutorService threads = Executors.newFixedThreadPool(2);
        try {
            Future<Outcome> first = threads.submit(() -> budget.trySpeech(ALICE, 400));
            assertThat(reading.await(5, TimeUnit.SECONDS)).isTrue();
            Future<Outcome> second = threads.submit(() -> budget.trySpeech(BOB, 400));
            answer.countDown();

            // The balance covers one of the two, whichever gets there first.
            assertThat(List.of(first.get(5, TimeUnit.SECONDS), second.get(5, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(Outcome.GRANTED, Outcome.LOW_RESERVE);
            assertThat(balanceReads).hasValue(1);
        } finally {
            answer.countDown();
            threads.shutdownNow();
        }
    }

    @Test
    void onlyGrantedIsGranted() {
        assertThat(Outcome.GRANTED.granted()).isTrue();
        assertThat(Outcome.USER_DAILY_LIMIT.granted()).isFalse();
        assertThat(Outcome.TOTAL_DAILY_LIMIT.granted()).isFalse();
        assertThat(Outcome.LOW_RESERVE.granted()).isFalse();
        assertThat(Outcome.BALANCE_UNREADABLE.granted()).isFalse();
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await(10, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private VoiceBudget budget() {
        VoiceProperties properties = new Binder(new MapConfigurationPropertySource(settings))
                .bindOrCreate("app.voice", Bindable.of(VoiceProperties.class));
        return new VoiceBudget(properties, clock, () -> source.get());
    }
}
