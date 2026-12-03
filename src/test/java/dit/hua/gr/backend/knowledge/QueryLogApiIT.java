package dit.hua.gr.backend.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sun.net.httpserver.HttpServer;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

/** What a search leaves behind in the query log, and what limits it. */
class QueryLogApiIT extends ApiTestBase {

    private static final String SEARCH = "/api/knowledge/search";
    private static final String FOUND = """
            {"outcome":"ok","asOf":"2026-12-01","results":[
              {"kind":"policy","ref":"reviews/2","clauseId":"REV-1.1","title":"Αξιολογήσεις",
               "url":"/policies/reviews/v/2","text":"Μία βαθμολογία.","score":0.7},
              {"kind":"capability","ref":"client.review.post","clauseId":null,"title":"Βαθμολόγηση",
               "url":"/help","text":"Πάτησε «Αξιολόγηση»","score":0.5}]}""";

    private static final List<String> bodies = new ArrayList<>();
    private static int answerStatus = 200;
    private static final HttpServer service = start();

    @MockitoSpyBean
    private QueryLogRepository log;

    @DynamicPropertySource
    static void knowledge(DynamicPropertyRegistry registry) {
        registry.add("knowledge.enabled", () -> "true");
        registry.add(
                "knowledge.url",
                () -> "http://127.0.0.1:" + service.getAddress().getPort());
        registry.add("knowledge.service-key", () -> "test-key");
        registry.add("knowledge.max-searches-per-minute", () -> "3");
    }

    private static HttpServer start() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/v1/search", exchange -> {
                bodies.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                byte[] answer = FOUND.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(answerStatus, answer.length);
                try (OutputStream out = exchange.getResponseBody()) {
                    out.write(answer);
                }
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @AfterAll
    static void stop() {
        service.stop(0);
    }

    @BeforeEach
    void forget() {
        bodies.clear();
        answerStatus = 200;
        log.deleteAll();
    }

    private ResultActions search(User user, String body) throws Exception {
        return mvc.perform(post(SEARCH)
                .header("Authorization", bearer(tokenFor(user)))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private User client() {
        return createUser("qlog", Role.CLIENT, true);
    }

    @Test
    void searchWritesOneRedactedRow() throws Exception {
        clock.set(Instant.parse("2026-12-04T10:00:00Z"));
        User user = client();

        search(user, "{\"query\":\"γράψτε μου στο a@example.com\",\"routeHint\":\"/client/projects\"}")
                .andExpect(status().isOk());

        assertThat(log.findAll()).singleElement().satisfies(row -> {
            assertThat(row.getUserId()).isEqualTo(user.getId());
            assertThat(row.getRole()).isEqualTo("CLIENT");
            assertThat(row.getQuery()).isEqualTo("γράψτε μου στο [email]");
            assertThat(row.getResultIds()).containsExactly("REV-1.1", "client.review.post");
            assertThat(row.getScores()).containsExactly(0.7f, 0.5f);
            assertThat(row.getOutcome()).isEqualTo("ok");
            assertThat(row.getLatencyMs()).isNotNegative();
            assertThat(row.getCreatedAt()).isEqualTo(Instant.parse("2026-12-04T10:00:00Z"));
        });
    }

    @Test
    void pastAsOfIsSentToTheService() throws Exception {
        search(client(), "{\"query\":\"κανόνες\",\"asOf\":\"2026-11-30\"}").andExpect(status().isOk());

        assertThat(json.readTree(bodies.get(0)).get("asOf").asText()).isEqualTo("2026-11-30");
    }

    @Test
    void futureAsOfIs400() throws Exception {
        clock.set(Instant.parse("2026-12-04T10:00:00Z"));

        search(client(), "{\"query\":\"κανόνες\",\"asOf\":\"2026-12-05\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        assertThat(bodies).isEmpty();
        assertThat(log.findAll()).isEmpty();
    }

    @Test
    void serviceDownReturns503AndExistingEndpointsStillWork() throws Exception {
        answerStatus = 503;
        User user = client();
        var project = createProject(user, ProjectStatus.PENDING);

        search(user, "{\"query\":\"κανόνες\"}").andExpect(status().isServiceUnavailable());

        assertThat(log.findAll()).isEmpty();
        mvc.perform(get("/api/knowledge/availability")
                        .param("action", "client.project.edit")
                        .param("target", String.valueOf(project.getId()))
                        .header("Authorization", bearer(tokenFor(user))))
                .andExpect(status().isOk());
    }

    @Test
    void aFailingLogNeverFailsTheSearch() throws Exception {
        doThrow(new IllegalStateException("database is away")).when(log).save(any());

        search(client(), "{\"query\":\"κανόνες\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.results[0].clauseId").value("REV-1.1"));
    }

    @Test
    void rateLimitReturns429AfterNRequests() throws Exception {
        User user = client();
        for (int i = 0; i < 3; i++) {
            search(user, "{\"query\":\"κανόνες\"}").andExpect(status().isOk());
        }

        search(user, "{\"query\":\"κανόνες\"}")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"));

        assertThat(bodies).hasSize(3);
        search(client(), "{\"query\":\"κανόνες\"}").andExpect(status().isOk());
    }
}
