package dit.hua.gr.backend.voice;

import dit.hua.gr.backend.service.RequestRateLimiter;
import java.time.Clock;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;

/** Voice mode. With {@code app.voice.enabled} unset or false none of it loads and {@code /api/voice/**} is a 404. */
@Configuration
@ConditionalOnProperty(prefix = "app.voice", name = "enabled", havingValue = "true")
@EnableConfigurationProperties(VoiceProperties.class)
public class VoiceConfig {

    private static final Logger log = LoggerFactory.getLogger(VoiceConfig.class);

    public VoiceConfig(VoiceProperties properties) {
        if (!properties.hasCredentials()) {
            log.warn("Voice is enabled but the ElevenLabs key or voice ID is missing; voice stays off");
        }
    }

    /** Closed with the context, which stops its connections. */
    @Bean
    public ElevenLabsClient elevenLabsClient(VoiceProperties properties, ObjectProvider<RestClient.Builder> builder) {
        return new ElevenLabsClient(properties, builder.getIfAvailable(RestClient::builder));
    }

    /** Checks the balance through the client; without key or voice ID it reads nothing and refuses everything. */
    @Bean
    public VoiceBudget voiceBudget(VoiceProperties properties, Clock clock, ElevenLabsClient client) {
        return new VoiceBudget(properties, clock, client::balance);
    }

    /** Single-use STT tokens per user. A replica counts its own. */
    @Bean
    public RequestRateLimiter voiceSttTokenLimiter(VoiceProperties properties, Clock clock) {
        return new RequestRateLimiter(properties.limits().sttTokensPerMinute(), Duration.ofMinutes(1), clock);
    }

    /** Spoken sentences per user. A replica counts its own. */
    @Bean
    public RequestRateLimiter voiceSpeechLimiter(VoiceProperties properties, Clock clock) {
        return new RequestRateLimiter(properties.limits().ttsRequestsPerMinute(), Duration.ofMinutes(1), clock);
    }
}
