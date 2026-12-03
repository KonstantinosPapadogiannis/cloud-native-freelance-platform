package dit.hua.gr.backend.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpServer;
import dit.hua.gr.backend.knowledge.KnowledgeCorpusAssembler.IngestItem;
import dit.hua.gr.backend.knowledge.KnowledgeCorpusAssembler.IngestRequest;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.task.SyncTaskExecutor;
import org.springframework.core.task.TaskExecutor;
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder;
import org.springframework.web.client.RestClient;

/** The client against a stand-in of the knowledge service on a local port. */
class KnowledgeIngestionClientTest {

    private record Call(String request, Headers headers, String body) {}

    private final List<Call> calls = new ArrayList<>();
    private final KnowledgeCorpusAssembler assembler = mock(KnowledgeCorpusAssembler.class);
    private final ObjectMapper mapper = Jackson2ObjectMapperBuilder.json().build();
    private int status = 200;
    private HttpServer server;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            calls.add(new Call(
                    exchange.getRequestMethod() + " " + exchange.getRequestURI(),
                    exchange.getRequestHeaders(),
                    new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
            byte[] answer = "{\"build_id\":1,\"chunks\":2,\"reused\":false}".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, answer.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(answer);
            }
        });
        server.start();
        when(assembler.assemble())
                .thenReturn(new IngestRequest(
                        "abc",
                        "test-model",
                        List.of(new IngestItem(
                                "policy",
                                "reviews/1",
                                "Αξιολογήσεις",
                                "/policies/reviews/v/1",
                                List.of("PUBLIC"),
                                LocalDate.of(2026, 1, 1),
                                null,
                                "### REV-1.1 Όρος",
                                Map.of(),
                                Map.of()))));
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    @Test
    void sendsTheCorpusWithTheServiceKeyAsTheServiceExpectsIt() throws IOException {
        client(true, new SyncTaskExecutor()).requestIngestion();

        assertThat(calls).singleElement().satisfies(call -> {
            assertThat(call.request()).isEqualTo("POST /v1/ingest");
            assertThat(call.headers().getFirst("X-Knowledge-Key")).isEqualTo("secret-key");
            assertThat(call.headers().getFirst("Content-Type")).startsWith("application/json");
            // uvicorn does not speak h2c: an upgrade attempt can lose the request body.
            assertThat(call.headers().getFirst("Upgrade")).isNull();
        });
        JsonNode body = mapper.readTree(calls.get(0).body());
        assertThat(body.get("corpus_hash").asText()).isEqualTo("abc");
        assertThat(body.get("model").asText()).isEqualTo("test-model");
        JsonNode item = body.get("items").get(0);
        assertThat(item.get("effective_from").asText()).isEqualTo("2026-01-01");
        assertThat(item.get("effective_to").isNull()).isTrue();
        assertThat(item.get("audiences").get(0).asText()).isEqualTo("PUBLIC");
    }

    @Test
    void aRefusedCorpusDoesNotReachTheCaller() {
        status = 422;

        assertThatCode(() -> client(true, new SyncTaskExecutor()).requestIngestion())
                .doesNotThrowAnyException();
        assertThat(calls).hasSize(1);
    }

    @Test
    void readinessFollowsTheService() {
        KnowledgeIngestionClient client = client(true, new SyncTaskExecutor());

        assertThat(client.ready()).isTrue();
        status = 503;
        assertThat(client.ready()).isFalse();
        server.stop(0);
        assertThat(client.ready()).isFalse();
        assertThat(calls).extracting(Call::request).containsOnly("GET /ready");
    }

    @Test
    void doesNothingWhileDisabled() {
        KnowledgeIngestionClient client = client(false, new SyncTaskExecutor());

        client.onStartup();

        assertThat(client.ready()).isFalse();
        assertThat(calls).isEmpty();
        verifyNoInteractions(assembler);
    }

    @Test
    void startupOnlyHandsTheWorkToTheExecutor() {
        List<Runnable> queued = new ArrayList<>();

        client(true, queued::add).onStartup();

        assertThat(queued).hasSize(1);
        assertThat(calls).isEmpty();
        verifyNoInteractions(assembler);
    }

    private KnowledgeIngestionClient client(boolean enabled, TaskExecutor executor) {
        var properties = new KnowledgeProperties(
                enabled,
                URI.create("http://127.0.0.1:" + server.getAddress().getPort()),
                "secret-key",
                "test-model",
                Duration.ofSeconds(10),
                30,
                180,
                30);
        return new KnowledgeIngestionClient(properties, assembler, RestClient.builder(), executor);
    }
}
