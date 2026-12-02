package dit.hua.gr.backend.knowledge;

import java.net.http.HttpClient;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.task.TaskExecutor;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Pushes the corpus to the knowledge service, always outside the calling thread. The platform does not depend on the
 * service: every failure ends in a log line, and the build that was active stays active.
 */
@Component
public class KnowledgeIngestionClient {

    private static final Logger log = LoggerFactory.getLogger(KnowledgeIngestionClient.class);
    private static final String KEY_HEADER = "X-Knowledge-Key";
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(2);
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(30);

    private final KnowledgeProperties properties;
    private final KnowledgeCorpusAssembler assembler;
    private final TaskExecutor executor;
    private final RestClient probe;
    private final RestClient ingestion;

    @Autowired
    public KnowledgeIngestionClient(
            KnowledgeProperties properties,
            KnowledgeCorpusAssembler assembler,
            RestClient.Builder builder,
            @Qualifier("knowledgeIngestExecutor") TaskExecutor executor) {
        this.properties = properties;
        this.assembler = assembler;
        this.executor = executor;
        // HTTP/1.1 only: the service's server does not speak h2c.
        HttpClient http = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(CONNECT_TIMEOUT)
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        this.probe = client(builder, http, READ_TIMEOUT);
        this.ingestion = client(builder, http, properties.ingestTimeout());
    }

    /** Runs after the policy registry has been loaded. */
    @EventListener(ApplicationReadyEvent.class)
    @Order(Ordered.LOWEST_PRECEDENCE)
    public void onStartup() {
        if (properties.enabled()) {
            requestIngestion();
        }
    }

    /** True when the service is switched on, answers and reaches its database. */
    public boolean ready() {
        if (!properties.enabled()) {
            return false;
        }
        try {
            probe.get().uri("/ready").retrieve().toBodilessEntity();
            return true;
        } catch (RestClientException e) {
            log.warn("Knowledge service not ready: {}", e.getMessage());
            return false;
        }
    }

    public void requestIngestion() {
        executor.execute(this::ingest);
    }

    private void ingest() {
        try {
            var request = assembler.assemble();
            String answer = ingestion
                    .post()
                    .uri("/v1/ingest")
                    .header(KEY_HEADER, properties.serviceKey())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(request)
                    .retrieve()
                    .body(String.class);
            log.info(
                    "Knowledge corpus of {} items ingested: {}", request.items().size(), answer);
        } catch (RuntimeException e) {
            log.warn("Knowledge corpus was not ingested", e);
        }
    }

    private RestClient client(RestClient.Builder builder, HttpClient http, Duration readTimeout) {
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(readTimeout);
        return builder.clone()
                .baseUrl(properties.url().toString())
                .requestFactory(factory)
                .build();
    }
}
