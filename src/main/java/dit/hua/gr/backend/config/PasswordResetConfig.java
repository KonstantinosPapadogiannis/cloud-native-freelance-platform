package dit.hua.gr.backend.config;

import dit.hua.gr.backend.service.RequestRateLimiter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.time.Clock;
import java.time.Duration;

@Configuration
public class PasswordResetConfig {

    /** Reset requests per client address; a replica counts its own. */
    @Bean
    public RequestRateLimiter passwordResetIpLimiter(Clock clock) {
        return new RequestRateLimiter(10, Duration.ofHours(1), clock);
    }

    /**
     * Sends reset emails off the request thread, so the response time does not tell whether an account exists.
     * A single worker keeps the order of sends.
     */
    @Bean
    public ThreadPoolTaskExecutor passwordResetMailExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(1);
        executor.setQueueCapacity(200);
        executor.setThreadNamePrefix("password-reset-mail-");
        executor.setWaitForTasksToCompleteOnShutdown(true);
        return executor;
    }
}
