package dit.hua.gr.backend.config;

import dit.hua.gr.backend.service.RequestRateLimiter;
import java.time.Clock;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class ChatLimitConfig {

    /**
     * Messages and attachments one account may send per minute, over all its conversations. Every send writes a row,
     * may store a file and wakes the other side over the socket, so this keeps one account from flooding the
     * database, the storage or somebody else's screen. A replica counts its own.
     */
    @Bean
    public RequestRateLimiter chatSendLimiter(@Value("${app.chat.max-sends-per-minute}") int max, Clock clock) {
        return new RequestRateLimiter(max, Duration.ofMinutes(1), clock);
    }
}
