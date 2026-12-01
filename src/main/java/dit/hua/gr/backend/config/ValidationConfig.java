package dit.hua.gr.backend.config;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import org.springframework.boot.autoconfigure.validation.ValidationConfigurationCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class ValidationConfig {

    /**
     * {@code @Future} and {@code @FutureOrPresent} on a deadline compare it with today in Greece, read from the
     * application clock. By default they use the JVM zone, which is UTC in the containers, so between midnight
     * and 02:00 or 03:00 Greek time yesterday's date still passed as today.
     */
    @Bean
    public ValidationConfigurationCustomizer platformClock(Clock clock) {
        Clock greek = new ZoneShiftedClock(clock, ClockConfig.PLATFORM_ZONE);
        return configuration -> configuration.clockProvider(() -> greek);
    }

    /**
     * The source clock's instants read in another zone. Hibernate Validator keeps the clock it is given for the
     * life of each validator, so this must keep asking the source rather than hold a fixed instant.
     */
    static final class ZoneShiftedClock extends Clock {

        private final Clock source;
        private final ZoneId zone;

        ZoneShiftedClock(Clock source, ZoneId zone) {
            this.source = source;
            this.zone = zone;
        }

        @Override
        public Instant instant() {
            return source.instant();
        }

        @Override
        public ZoneId getZone() {
            return zone;
        }

        @Override
        public Clock withZone(ZoneId other) {
            return other.equals(zone) ? this : new ZoneShiftedClock(source, other);
        }
    }
}
