package dit.hua.gr.backend.config;

import dit.hua.gr.backend.service.RequestRateLimiter;
import java.time.Clock;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class RegistrationConfig {

    /**
     * Sign-ups per client address, by password and through a provider together. Sign-up says when a name or an
     * address is taken, so this keeps anyone from testing them in bulk. A replica counts its own.
     */
    @Bean
    public RequestRateLimiter registrationLimiter(@Value("${app.registration.max-per-hour}") int max, Clock clock) {
        return new RequestRateLimiter(max, Duration.ofHours(1), clock);
    }

    /**
     * Polls of the sign-up status per client address. The pending page asks every five seconds and each ask takes a
     * row lock, so this bounds the load one address can put on the database without cutting off a few open tabs.
     */
    @Bean
    public RequestRateLimiter pendingStatusLimiter(
            @Value("${app.registration.max-status-polls-per-minute}") int max, Clock clock) {
        return new RequestRateLimiter(max, Duration.ofMinutes(1), clock);
    }
}
