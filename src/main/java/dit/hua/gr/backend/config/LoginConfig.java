package dit.hua.gr.backend.config;

import dit.hua.gr.backend.service.RequestRateLimiter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;
import java.time.Duration;

@Configuration
public class LoginConfig {

    /** Wrong usernames or passwords per client address. A replica counts its own. */
    @Bean
    public RequestRateLimiter loginLimiter(@Value("${app.login.max-failures-per-ten-minutes}") int max, Clock clock) {
        return new RequestRateLimiter(max, Duration.ofMinutes(10), clock);
    }
}
