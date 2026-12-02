package dit.hua.gr.backend.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.service.PostgresChatCluster;
import java.time.Duration;
import javax.sql.DataSource;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.jdbc.DataSourceProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** The default: backend replicas share chat events and presence through the application database. */
@Configuration
@ConditionalOnProperty(name = "app.chat.cluster", havingValue = "postgres", matchIfMissing = true)
public class ChatClusterConfig {
    /** Three missed heartbeats. */
    private static final Duration STALE_AFTER = Duration.ofSeconds(60);

    @Bean(initMethod = "start", destroyMethod = "stop")
    PostgresChatCluster chatCluster(DataSource dataSource, DataSourceProperties properties, ObjectMapper mapper) {
        return new PostgresChatCluster(
                dataSource,
                mapper,
                properties.determineUrl(),
                properties.determineUsername(),
                properties.determinePassword(),
                STALE_AFTER);
    }
}
