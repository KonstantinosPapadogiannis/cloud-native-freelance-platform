package dit.hua.gr.backend.voice;

import dit.hua.gr.backend.config.ClockConfig;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.OptionalLong;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Spending limits of voice mode, kept in memory per instance. Characters spoken per user and in total, and STT
 * tokens per user, reset at midnight in Athens. Every grant must also leave the ElevenLabs balance at or above the reserve; the balance is the
 * last read, at most {@code balanceCacheTtl} old, minus what this instance granted that the read may not show yet:
 * everything granted after the read, and what was granted up to {@code balanceSettleWindow} before it, because
 * ElevenLabs updates the balance late. Counting a charge twice only makes the reserve stricter. If the balance cannot
 * be read, every request is refused, so voice fails closed and the app goes on with text.
 *
 * <p>A grant whose upstream call certainly charged nothing is given back with {@link #refundSpeech} or
 * {@link #refundSttToken}.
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
    /** Held while the balance is read; taken before the budget's own lock, never inside it. */
    private final Object balanceReading = new Object();

    private LocalDate day;
    private final Map<Integer, Integer> charsByUser = new HashMap<>();
    private int charsTotal;
    private final Map<Integer, Integer> sttTokensByUser = new HashMap<>();

    private Instant balanceReadAt;
    private long balanceRead;
    /** Grants the last read may not show yet, oldest first, and the sum of their credits. */
    private final Deque<Charge> unsettled = new ArrayDeque<>();

    private long unsettledCredits;

    private enum Kind {
        SPEECH,
        STT_TOKEN
    }

    private record Charge(Instant at, LocalDate day, int userId, Kind kind, int chars, long credits) {}

    /** {@code balanceSource} gives the credits left on the account, or nothing when it cannot tell. */
    public VoiceBudget(VoiceProperties properties, Clock clock, Supplier<OptionalLong> balanceSource) {
        this.properties = properties;
        this.clock = clock;
        this.balanceSource = balanceSource;
    }

    /** Speaking {@code chars} characters for a user; counted only when granted. */
    public Outcome trySpeech(int userId, int chars) {
        long credits = credits(chars * properties.ttsCreditMultiplier());
        return grant(userId, Kind.SPEECH, chars, credits, () -> dailyRoom(userId, chars));
    }

    /**
     * A single-use STT token, charged as a whole session. Refused once the user's tokens or characters of the day are
     * used up.
     */
    public Outcome trySttToken(int userId) {
        long credits = credits(properties.limits().sttSessionSeconds() * properties.sttCreditsPerMinute() / 60.0);
        return grant(userId, Kind.STT_TOKEN, 0, credits, () -> sttRoom(userId));
    }

    /**
     * Checks the daily limits and then the reserve, and counts the request only if both pass. A balance that has to be
     * read first is read between the two checks, without holding the budget, and the limits are checked again after it.
     */
    private Outcome grant(int userId, Kind kind, int chars, long credits, Supplier<Outcome> dailyRoom) {
        boolean justRead = false;
        while (true) {
            synchronized (this) {
                rollDay();
                Outcome outcome = dailyRoom.get();
                if (!outcome.granted()) {
                    return outcome;
                }
                if (balanceReadAt != null && (justRead || isFresh(clock.instant()))) {
                    if (balanceRead - unsettledCredits - credits < properties.minReserveCredits()) {
                        return Outcome.LOW_RESERVE;
                    }
                    count(userId, kind, chars);
                    charge(userId, kind, chars, credits);
                    return Outcome.GRANTED;
                }
            }
            if (!readBalanceIfStale()) {
                return Outcome.BALANCE_UNREADABLE;
            }
            justRead = true;
        }
    }

    private Outcome sttRoom(int userId) {
        return sttTokensByUser.getOrDefault(userId, 0) < properties.limits().dailySttTokensPerUser()
                ? dailyRoom(userId, 1)
                : Outcome.USER_DAILY_LIMIT;
    }

    private void count(int userId, Kind kind, int chars) {
        if (kind == Kind.STT_TOKEN) {
            sttTokensByUser.merge(userId, 1, Integer::sum);
        } else {
            charsByUser.merge(userId, chars, Integer::sum);
            charsTotal += chars;
        }
    }

    /**
     * Gives back the latest granted speech of {@code chars} characters for the user: its credits always, its
     * characters only while it is still the same day. Nothing happens when there is no such grant.
     */
    public synchronized void refundSpeech(int userId, int chars) {
        refund(userId, Kind.SPEECH, chars);
    }

    /**
     * Gives back the user's latest STT token: its credits always, its place in the day only while it is still the same
     * day. Nothing happens when there is none.
     */
    public synchronized void refundSttToken(int userId) {
        refund(userId, Kind.STT_TOKEN, 0);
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

    private void charge(int userId, Kind kind, int chars, long credits) {
        unsettled.addLast(new Charge(clock.instant(), day, userId, kind, chars, credits));
        unsettledCredits += credits;
    }

    private void refund(int userId, Kind kind, int chars) {
        rollDay();
        for (Iterator<Charge> it = unsettled.descendingIterator(); it.hasNext(); ) {
            Charge charge = it.next();
            if (charge.userId() == userId && charge.kind() == kind && charge.chars() == chars) {
                it.remove();
                unsettledCredits -= charge.credits();
                if (charge.day().equals(day)) {
                    if (kind == Kind.STT_TOKEN) {
                        sttTokensByUser.computeIfPresent(userId, (id, tokens) -> tokens > 1 ? tokens - 1 : null);
                    } else {
                        charsByUser.computeIfPresent(userId, (id, spoken) -> spoken > chars ? spoken - chars : null);
                        charsTotal = Math.max(0, charsTotal - chars);
                    }
                }
                return;
            }
        }
    }

    private boolean isFresh(Instant now) {
        return now.isBefore(balanceReadAt.plus(properties.balanceCacheTtl()));
    }

    /**
     * Reads the balance once the last read is older than the cache allows, and says whether there is one to go by. A
     * fresh read is trusted for the grants made a whole settle window before it. Requests that need the balance while
     * it is being read wait for that read; everything else on the budget goes on.
     */
    private boolean readBalanceIfStale() {
        synchronized (balanceReading) {
            Instant now = clock.instant();
            synchronized (this) {
                if (balanceReadAt != null && isFresh(now)) {
                    return true;
                }
            }
            OptionalLong read = readBalance();
            synchronized (this) {
                if (read.isEmpty()) {
                    balanceReadAt = null;
                    return false;
                }
                balanceRead = read.getAsLong();
                balanceReadAt = now;
                Instant settled = now.minus(properties.balanceSettleWindow());
                while (!unsettled.isEmpty() && !unsettled.peekFirst().at().isAfter(settled)) {
                    unsettledCredits -= unsettled.removeFirst().credits();
                }
                return true;
            }
        }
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
            sttTokensByUser.clear();
        }
    }

    private static long credits(double exact) {
        return (long) Math.ceil(exact);
    }
}
