package dit.hua.gr.backend.config;

import dit.hua.gr.backend.service.RequestRateLimiter;
import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.web.client.RestClient;

/** Outgoing calls to the sign-in providers. */
@Configuration
public class OAuthConfig {

    /** Trips to a provider started per client address; a replica counts its own. */
    @Bean
    public RequestRateLimiter oauthStartLimiter(Clock clock) {
        return new RequestRateLimiter(30, Duration.ofMinutes(10), clock);
    }

    /** One thread: security notices are rare, and a slow mail server must not hold up the request. */
    @Bean
    public ThreadPoolTaskExecutor securityMailExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(1);
        executor.setQueueCapacity(200);
        executor.setThreadNamePrefix("security-mail-");
        executor.setWaitForTasksToCompleteOnShutdown(true);
        executor.setAwaitTerminationSeconds(10);
        return executor;
    }

    @Bean
    public RestClient oauthRestClient() {
        // Redirects are not followed: a client secret goes to the configured address or nowhere.
        HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(Duration.ofSeconds(10));
        return RestClient.builder()
                .requestFactory(factory)
                .defaultHeader("User-Agent", "ErgoHub")
                .build();
    }
}
