package dit.hua.gr.backend.config;

import java.time.Clock;
import java.time.ZoneId;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class ClockConfig {

    /** Calendar dates on the platform, such as project deadlines, are days in Greece whatever zone the server runs in. */
    public static final ZoneId PLATFORM_ZONE = ZoneId.of("Europe/Athens");

    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }
}
