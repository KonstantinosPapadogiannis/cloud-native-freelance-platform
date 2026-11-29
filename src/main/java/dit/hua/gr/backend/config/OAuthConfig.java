package dit.hua.gr.backend.config;

import dit.hua.gr.backend.service.RequestRateLimiter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;

/** Outgoing calls to the sign-in providers. */
@Configuration
public class OAuthConfig {

    /** Trips to a provider started per client address; a replica counts its own. */
    @Bean
    public RequestRateLimiter oauthStartLimiter(Clock clock) {
        return new RequestRateLimiter(30, Duration.ofMinutes(10), clock);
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
        return RestClient.builder().requestFactory(factory)
                .defaultHeader("User-Agent", "ErgoHub")
                .build();
    }
}
