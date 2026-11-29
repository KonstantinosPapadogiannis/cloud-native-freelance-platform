package dit.hua.gr.backend.config;

import dit.hua.gr.backend.service.RequestRateLimiter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;
import java.time.Duration;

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
}
