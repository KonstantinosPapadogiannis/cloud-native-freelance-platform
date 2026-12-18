package dit.hua.gr.backend.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * A soft limit on password guesses against one account, however many addresses they come from.
 *
 * <p>It never locks an account for good, since that would let anyone lock a victim out. The first
 * {@code freeFailures} attempts pass; from the next one on, each attempt that is let through opens a wait that starts
 * at {@code baseDelay} and doubles up to {@code maxDelay}. Attempts during a wait are refused without being checked
 * and do not extend it. The wait is a point in time read from the {@link Clock}, so no thread sleeps.
 *
 * <p>An attempt is counted when it starts, not when it fails: counting after the password check would let a burst of
 * parallel requests all pass before the first failure is known. A sign-in that turns out right calls
 * {@link #succeeded}, which forgets the account. The count is also forgotten after {@link #QUIET} without attempts
 * past the end of the last wait.
 *
 * <p>Names that do not exist are counted like real ones, so the answer never says whether an account exists.
 * Counters live in memory and belong to one replica. The map is pruned and capped, so spraying random names cannot
 * grow it without limit.
 */
public class AccountLoginThrottle {

    /** Time without attempts, after the last wait ends, before an account is forgotten. */
    static final Duration QUIET = Duration.ofMinutes(15);

    static final int DEFAULT_MAX_KEYS = 50_000;
    private static final int MAX_KEY_LENGTH = 255;

    private record State(int attempts, Instant last, Instant blockedUntil) {

        boolean blocked(Instant now) {
            return blockedUntil.isAfter(now);
        }

        boolean forgettable(Instant now) {
            Instant end = blockedUntil.isAfter(last) ? blockedUntil : last;
            return now.isAfter(end.plus(QUIET));
        }
    }

    private final int freeFailures;
    private final Duration baseDelay;
    private final Duration maxDelay;
    private final Clock clock;
    private final int maxKeys;
    private final Map<String, State> states = new ConcurrentHashMap<>();

    public AccountLoginThrottle(int freeFailures, Duration baseDelay, Duration maxDelay, Clock clock) {
        this(freeFailures, baseDelay, maxDelay, clock, DEFAULT_MAX_KEYS);
    }

    AccountLoginThrottle(int freeFailures, Duration baseDelay, Duration maxDelay, Clock clock, int maxKeys) {
        this.freeFailures = freeFailures;
        this.baseDelay = baseDelay;
        this.maxDelay = maxDelay;
        this.clock = clock;
        this.maxKeys = maxKeys;
    }

    /**
     * Counts one password attempt against {@code username}.
     *
     * @return the wait left when the account is in a delay (the attempt is refused and not counted), or empty when
     *     the attempt may go on
     */
    public Optional<Duration> tryAttempt(String username) {
        Instant now = clock.instant();
        String key = keyOf(username);
        if (!states.containsKey(key) && states.size() >= maxKeys) {
            makeRoom(now);
            if (states.size() >= maxKeys) {
                // Every slot holds an account in a wait: an unknown name is let through rather than evicting one.
                return Optional.empty();
            }
        }
        Duration[] wait = {null};
        states.compute(key, (k, old) -> {
            State state = old == null || old.forgettable(now) ? new State(0, now, Instant.MIN) : old;
            if (state.blocked(now)) {
                wait[0] = Duration.between(now, state.blockedUntil());
                return state;
            }
            int attempts = state.attempts() + 1;
            Instant blockedUntil = attempts > freeFailures ? now.plus(delayFor(attempts)) : Instant.MIN;
            return new State(attempts, now, blockedUntil);
        });
        return Optional.ofNullable(wait[0]);
    }

    /** The password was right: the account starts again with a clean count. */
    public void succeeded(String username) {
        states.remove(keyOf(username));
    }

    private Duration delayFor(int attempts) {
        int doublings = attempts - freeFailures - 1;
        // Past 30 doublings any realistic base delay is over the ceiling; the cap also avoids shifting out of range.
        if (doublings >= 30) {
            return maxDelay;
        }
        Duration delay = baseDelay.multipliedBy(1L << doublings);
        return delay.compareTo(maxDelay) > 0 ? maxDelay : delay;
    }

    private void makeRoom(Instant now) {
        states.values().removeIf(s -> s.forgettable(now));
        if (states.size() < maxKeys) {
            return;
        }
        // Still full: drop the quietest tenth of the accounts that are not in a wait.
        int drop = Math.max(1, maxKeys / 10);
        states.entrySet().stream()
                .filter(e -> !e.getValue().blocked(now))
                .sorted(Comparator.comparing(e -> e.getValue().last()))
                .limit(drop)
                .map(Map.Entry::getKey)
                .toList()
                .forEach(states::remove);
    }

    /** Usernames are case sensitive in the database, so the key keeps the case. Only its length is bounded. */
    private static String keyOf(String username) {
        return username.length() > MAX_KEY_LENGTH ? username.substring(0, MAX_KEY_LENGTH) : username;
    }

    int size() {
        return states.size();
    }

    int longestKey() {
        return states.keySet().stream().mapToInt(String::length).max().orElse(0);
    }
}
