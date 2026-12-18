package dit.hua.gr.backend.config;

import dit.hua.gr.backend.service.AccountLoginThrottle;
import dit.hua.gr.backend.service.RequestRateLimiter;
import java.time.Clock;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class LoginConfig {

    /** Wrong usernames or passwords per client address. A replica counts its own. */
    @Bean
    public RequestRateLimiter loginLimiter(@Value("${app.login.max-failures-per-ten-minutes}") int max, Clock clock) {
        return new RequestRateLimiter(max, Duration.ofMinutes(10), clock);
    }

    /** Password attempts per account, from any address. A replica counts its own. */
    @Bean
    public AccountLoginThrottle accountLoginThrottle(
            @Value("${app.login.account-free-failures}") int freeFailures,
            @Value("${app.login.account-max-delay}") Duration maxDelay,
            Clock clock) {
        return new AccountLoginThrottle(freeFailures, Duration.ofSeconds(30), maxDelay, clock);
    }
}
