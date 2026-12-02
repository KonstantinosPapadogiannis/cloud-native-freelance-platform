package dit.hua.gr.backend.knowledge;

import com.fasterxml.jackson.annotation.JsonProperty;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import java.net.http.HttpClient;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** One search of the knowledge service, on behalf of a caller who is waiting for the answer. */
@Component
public class KnowledgeSearchClient {

    private static final Logger log = LoggerFactory.getLogger(KnowledgeSearchClient.class);
    private static final String KEY_HEADER = "X-Knowledge-Key";
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(2);
    /** The first search after a restart loads the model. */
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(30);

    public record Query(
            String query,
            Set<String> audiences,
            @JsonProperty("asOf") LocalDate asOf) {}

    public record Found(
            String kind, String ref, String clauseId, String title, String url, String text, double score) {}

    public record Answer(String outcome, LocalDate asOf, List<Found> results) {}

    private final KnowledgeProperties properties;
    private final RestClient service;

    public KnowledgeSearchClient(KnowledgeProperties properties, RestClient.Builder builder) {
        this.properties = properties;
        // HTTP/1.1 only: the service's server does not speak h2c.
        HttpClient http = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(CONNECT_TIMEOUT)
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(READ_TIMEOUT);
        this.service = builder.clone()
                .baseUrl(properties.url().toString())
                .requestFactory(factory)
                .build();
    }

    /** @throws ApiException 503 when the service is switched off or does not answer. */
    public Answer search(Query query) {
        if (!properties.enabled()) {
            throw unavailable();
        }
        try {
            Answer answer = service.post()
                    .uri("/v1/search")
                    .header(KEY_HEADER, properties.serviceKey())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(query)
                    .retrieve()
                    .body(Answer.class);
            if (answer == null || answer.results() == null) {
                throw unavailable();
            }
            return answer;
        } catch (RestClientException e) {
            // The message may repeat the query, which is not logged.
            log.warn("Knowledge search failed: {}", e.getClass().getSimpleName());
            throw unavailable();
        }
    }

    private static ApiException unavailable() {
        return new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                ErrorCode.KNOWLEDGE_UNAVAILABLE,
                "The knowledge service is not available");
    }
}
