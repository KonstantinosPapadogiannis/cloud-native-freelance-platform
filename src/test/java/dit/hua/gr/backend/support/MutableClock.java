package dit.hua.gr.backend.support;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;

/**
 * A clock that tests move by hand. By default it follows real time plus an offset, so tests sharing a context
 * that never touch it see time pass as usual; {@link #freeze()} stops it for exact boundary checks.
 */
public class MutableClock extends Clock {

    private volatile Duration offset = Duration.ZERO;
    private volatile Instant fixed;

    public void advance(Duration by) {
        if (fixed != null) {
            fixed = fixed.plus(by);
        } else {
            offset = offset.plus(by);
        }
    }

    /** Stops the clock at the current second. */
    public void freeze() {
        fixed = instant().truncatedTo(ChronoUnit.SECONDS);
    }

    /** Stops the clock at this instant. */
    public void set(Instant to) {
        fixed = to;
    }

    /** Back to real time, for tests that share the context. */
    public void reset() {
        fixed = null;
        offset = Duration.ZERO;
    }

    @Override
    public Instant instant() {
        Instant at = fixed;
        return at != null ? at : Instant.now().plus(offset);
    }

    @Override
    public ZoneId getZone() {
        return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
        return this;
    }
}
