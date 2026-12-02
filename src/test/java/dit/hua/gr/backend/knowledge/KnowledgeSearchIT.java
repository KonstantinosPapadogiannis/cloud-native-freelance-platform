package dit.hua.gr.backend.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.sun.net.httpserver.HttpServer;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.support.ApiTestBase;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/** The search endpoint against a stand-in of the knowledge service on a local port. */
class KnowledgeSearchIT extends ApiTestBase {

    private static final String SEARCH = "/api/knowledge/search";
    private static final String FOUND = """
            {"outcome":"ok","asOf":"2026-12-01","results":[
              {"kind":"policy","ref":"reviews/2","clauseId":"REV-1.1","title":"Αξιολογήσεις",
               "url":"/policies/reviews/v/2","text":"Μία βαθμολογία.","score":0.7},
              {"kind":"help","ref":"account-security","clauseId":"H-ACC-1","title":"Ασφάλεια",
               "url":"/help/account-security","text":"Αλλαγή κωδικού.","score":0.6},
              {"kind":"capability","ref":"client.review.create","clauseId":null,"title":"Βαθμολόγηση",
               "url":"/help","text":"Πάτησε «Αξιολόγηση»","score":0.5}]}""";

    private static final List<String> bodies = new ArrayList<>();
    private static final List<String> keys = new ArrayList<>();
    private static int answerStatus = 200;
    private static final HttpServer service = start();

    @DynamicPropertySource
    static void knowledge(DynamicPropertyRegistry registry) {
        registry.add("knowledge.enabled", () -> "true");
        registry.add(
                "knowledge.url",
                () -> "http://127.0.0.1:" + service.getAddress().getPort());
        registry.add("knowledge.service-key", () -> "test-key");
    }

    private static HttpServer start() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/v1/search", exchange -> {
                bodies.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                keys.add(exchange.getRequestHeaders().getFirst("X-Knowledge-Key"));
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
        keys.clear();
        answerStatus = 200;
    }

    private ResultActions search(Role role, String body) throws Exception {
        String token = bearer(tokenFor(createUser("search-" + role + "-" + System.nanoTime(), role, true)));
        return mvc.perform(post(SEARCH)
                .header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private JsonNode sent() throws Exception {
        assertThat(bodies).hasSize(1);
        return json.readTree(bodies.get(0));
    }

    @Test
    void everyRoleSearchesWithItsOwnAudiences() throws Exception {
        for (Role role : Role.values()) {
            bodies.clear();

            search(role, "{\"query\":\"βαθμολογία\"}").andExpect(status().isOk());

            assertThat(json.convertValue(sent().get("audiences"), List.class))
                    .containsExactlyInAnyOrder("PUBLIC", "SIGNED_IN", role.name());
            assertThat(sent().get("query").asText()).isEqualTo("βαθμολογία");
            assertThat(keys.get(keys.size() - 1)).isEqualTo("test-key");
        }
    }

    @Test
    void audiencesAndDateSentByTheCallerAreIgnored() throws Exception {
        // 22:30 UTC is already the next day in Athens.
        clock.set(Instant.parse("2026-11-30T22:30:00Z"));

        search(Role.CLIENT, """
                {"query":"κανόνες","audiences":["ADMIN"],"asOf":"2030-01-01","k":10}""").andExpect(status().isOk());

        assertThat(json.convertValue(sent().get("audiences"), List.class))
                .containsExactlyInAnyOrder("PUBLIC", "SIGNED_IN", "CLIENT");
        assertThat(sent().get("asOf").asText()).isEqualTo("2026-12-01");
        assertThat(json.convertValue(sent(), Map.class)).containsOnlyKeys("query", "audiences", "asOf");
    }

    @Test
    void resultsNameThePolicyVersionAndSection() throws Exception {
        search(Role.FREELANCER, "{\"query\":\"βαθμολογία\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("ok"))
                .andExpect(jsonPath("$.asOf").value("2026-12-01"))
                .andExpect(jsonPath("$.results[0].slug").value("reviews"))
                .andExpect(jsonPath("$.results[0].version").value(2))
                .andExpect(jsonPath("$.results[0].clauseId").value("REV-1.1"))
                .andExpect(jsonPath("$.results[0].text").value("Μία βαθμολογία."))
                .andExpect(jsonPath("$.results[0].url").value("/policies/reviews/v/2"))
                .andExpect(jsonPath("$.results[1].slug").value("account-security"))
                .andExpect(jsonPath("$.results[1].version").isEmpty())
                .andExpect(jsonPath("$.results[2].slug").value("client.review.create"));
    }

    @Test
    void anonymousCallersAreRefused() throws Exception {
        mvc.perform(post(SEARCH).contentType(MediaType.APPLICATION_JSON).content("{\"query\":\"κανόνες\"}"))
                .andExpect(status().isUnauthorized());

        assertThat(bodies).isEmpty();
    }

    @Test
    void blankAndOverlongQueriesAreRefused() throws Exception {
        for (String body : new String[] {"{}", "{\"query\":\"  \"}", "{\"query\":\"" + "α".repeat(501) + "\"}"}) {
            search(Role.CLIENT, body).andExpect(status().isBadRequest());
        }
        assertThat(bodies).isEmpty();
    }

    @Test
    void aFailingServiceAnswers503() throws Exception {
        answerStatus = 503;

        search(Role.CLIENT, "{\"query\":\"κανόνες\"}")
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("KNOWLEDGE_UNAVAILABLE"));
    }
}
