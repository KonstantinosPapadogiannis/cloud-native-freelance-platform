package dit.hua.gr.backend.voice;

import dit.hua.gr.backend.config.ClockConfig;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.OptionalLong;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Spending limits of voice mode, kept in memory per instance. Characters spoken per user and in total reset at
 * midnight in Athens. Every grant must also leave the ElevenLabs balance at or above the reserve; the balance is the
 * last read, at most {@code balanceCacheTtl} old, minus what this instance granted since. If it cannot be read, every
 * request is refused, so voice fails closed and the app goes on with text.
 */
public class VoiceBudget {

    private static final Logger log = LoggerFactory.getLogger(VoiceBudget.class);

    /** Why a request was refused, for the log; the caller answers them all the same way. */
    public enum Outcome {
        GRANTED,
        USER_DAILY_LIMIT,
        TOTAL_DAILY_LIMIT,
        LOW_RESERVE,
        BALANCE_UNREADABLE;

        public boolean granted() {
            return this == GRANTED;
        }
    }

    private final VoiceProperties properties;
    private final Clock clock;
    private final Supplier<OptionalLong> balanceSource;

    private LocalDate day;
    private final Map<Integer, Integer> charsByUser = new HashMap<>();
    private int charsTotal;

    private Instant balanceReadAt;
    private long balanceRead;
    private long chargedSinceRead;

    /** {@code balanceSource} gives the credits left on the account, or nothing when it cannot tell. */
    public VoiceBudget(VoiceProperties properties, Clock clock, Supplier<OptionalLong> balanceSource) {
        this.properties = properties;
        this.clock = clock;
        this.balanceSource = balanceSource;
    }

    /** Speaking {@code chars} characters for a user; counted only when granted. */
    public synchronized Outcome trySpeech(int userId, int chars) {
        rollDay();
        Outcome outcome = dailyRoom(userId, chars);
        if (outcome.granted()) {
            outcome = reserve(credits(chars * properties.ttsCreditMultiplier()));
        }
        if (outcome.granted()) {
            charsByUser.merge(userId, chars, Integer::sum);
            charsTotal += chars;
        }
        return outcome;
    }

    /** A single-use STT token, charged as a whole session. Refused once the user's day is used up. */
    public synchronized Outcome trySttToken(int userId) {
        rollDay();
        Outcome outcome = dailyRoom(userId, 1);
        if (outcome.granted()) {
            int seconds = properties.limits().sttSessionSeconds();
            outcome = reserve(credits(seconds * properties.sttCreditsPerMinute() / 60.0));
        }
        return outcome;
    }

    /** Characters the user may still have spoken today, within both the user and the total limit. */
    public synchronized int dailyCharsLeft(int userId) {
        rollDay();
        int userLeft = properties.limits().dailyCharsPerUser() - charsByUser.getOrDefault(userId, 0);
        int totalLeft = properties.limits().dailyCharsTotal() - charsTotal;
        return Math.max(0, Math.min(userLeft, totalLeft));
    }

    private Outcome dailyRoom(int userId, int chars) {
        if (charsByUser.getOrDefault(userId, 0) + chars > properties.limits().dailyCharsPerUser()) {
            return Outcome.USER_DAILY_LIMIT;
        }
        if (charsTotal + chars > properties.limits().dailyCharsTotal()) {
            return Outcome.TOTAL_DAILY_LIMIT;
        }
        return Outcome.GRANTED;
    }

    private Outcome reserve(long credits) {
        OptionalLong balance = balance();
        if (balance.isEmpty()) {
            return Outcome.BALANCE_UNREADABLE;
        }
        if (balance.getAsLong() - credits < properties.minReserveCredits()) {
            return Outcome.LOW_RESERVE;
        }
        chargedSinceRead += credits;
        return Outcome.GRANTED;
    }

    /** The last read minus what was granted since, read again once it is older than the cache allows. */
    private OptionalLong balance() {
        Instant now = clock.instant();
        if (balanceReadAt == null || !now.isBefore(balanceReadAt.plus(properties.balanceCacheTtl()))) {
            OptionalLong read = readBalance();
            if (read.isEmpty()) {
                balanceReadAt = null;
                return OptionalLong.empty();
            }
            balanceRead = read.getAsLong();
            balanceReadAt = now;
            chargedSinceRead = 0;
        }
        return OptionalLong.of(balanceRead - chargedSinceRead);
    }

    private OptionalLong readBalance() {
        try {
            OptionalLong read = balanceSource.get();
            return read == null ? OptionalLong.empty() : read;
        } catch (RuntimeException e) {
            log.warn("Voice balance could not be read: {}", e.getClass().getSimpleName());
            return OptionalLong.empty();
        }
    }

    private void rollDay() {
        LocalDate today = LocalDate.ofInstant(clock.instant(), ClockConfig.PLATFORM_ZONE);
        if (!today.equals(day)) {
            day = today;
            charsByUser.clear();
            charsTotal = 0;
        }
    }

    private static long credits(double exact) {
        return (long) Math.ceil(exact);
    }
}
