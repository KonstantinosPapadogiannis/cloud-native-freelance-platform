package dit.hua.gr.backend.policy;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class PolicyControllerIT extends ApiTestBase {

    @Autowired
    private PolicyDocumentRepository documents;

    @Autowired
    private PolicyVersionRepository versions;

    private String terms;
    private String handbook;
    private LocalDate past;
    private LocalDate future;

    @BeforeEach
    void fixtures() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        terms = "terms-" + suffix;
        handbook = "admin-handbook-" + suffix;
        LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneId.of("Europe/Athens"));
        past = today.minusDays(30);
        future = today.plusDays(30);

        PolicyDocument termsDoc = documents.save(new PolicyDocument(terms, "Όροι χρήσης"));
        version(termsDoc, 1, past, Set.of("PUBLIC"));
        version(termsDoc, 2, future, Set.of("PUBLIC"));
        version(documents.save(new PolicyDocument(handbook, "Εγχειρίδιο διαχειριστή")), 1, past, Set.of("ADMIN"));
    }

    @Test
    void anonymousListExcludesAdminHandbook() throws Exception {
        assertThat(slugs(ok(get("/api/public/policies")))).contains(terms).doesNotContain(handbook);
    }

    @Test
    void adminSeesAdminHandbook() throws Exception {
        String admin = bearer(tokenFor(createUser("policy-admin", Role.ADMIN, true)));

        assertThat(slugs(ok(get("/api/public/policies").header("Authorization", admin))))
                .contains(terms, handbook);
        assertThat(ok(get("/api/public/policies/" + handbook).header("Authorization", admin))
                        .get("body")
                        .asText())
                .isEqualTo("Body 1");
    }

    @Test
    void invisibleAndMissingSlugGiveIdenticalNotFound() throws Exception {
        for (String suffix : List.of("", "/versions", "/versions/1")) {
            var hidden = mvc.perform(get("/api/public/policies/" + handbook + suffix))
                    .andReturn()
                    .getResponse();
            var missing = mvc.perform(get("/api/public/policies/no-such-policy" + suffix))
                    .andReturn()
                    .getResponse();

            assertThat(hidden.getStatus()).isEqualTo(404);
            assertThat(missing.getStatus()).isEqualTo(404);
            // "instance" repeats the requested path, so it is the only part allowed to differ.
            assertThat(hidden.getContentAsString().replace(handbook, "no-such-policy"))
                    .isEqualTo(missing.getContentAsString())
                    .contains("NOT_FOUND");
        }
    }

    @Test
    void bodyCarriesTheConfiguredContactAddress() throws Exception {
        PolicyDocument document = documents.save(new PolicyDocument(terms + "-contact", "Επικοινωνία"));
        versions.save(new PolicyVersion(
                document,
                1,
                past,
                "pending",
                "Change 1",
                "Γράψτε στο {{CONTACT_EMAIL}}.",
                "0".repeat(64),
                Instant.now(),
                Set.of("PUBLIC")));

        assertThat(ok(get("/api/public/policies/" + terms + "-contact"))
                        .get("body")
                        .asText())
                .isEqualTo("Γράψτε στο contact@ergohub.local.");
    }

    @Test
    void upcomingVersionIsFlaggedNotCurrent() throws Exception {
        JsonNode current = ok(get("/api/public/policies/" + terms));
        assertThat(current.get("version").asInt()).isEqualTo(1);
        assertThat(current.get("upcoming").asBoolean()).isFalse();

        JsonNode upcoming = ok(get("/api/public/policies/" + terms + "/versions/2"));
        assertThat(upcoming.get("upcoming").asBoolean()).isTrue();
        assertThat(upcoming.get("effectiveFrom").asText()).isEqualTo(future.toString());

        JsonNode summary = null;
        for (JsonNode node : ok(get("/api/public/policies"))) {
            if (terms.equals(node.get("slug").asText())) {
                summary = node;
            }
        }
        assertThat(summary).isNotNull();
        assertThat(summary.get("currentVersion").asInt()).isEqualTo(1);
        assertThat(summary.get("upcomingVersion").asInt()).isEqualTo(2);
        assertThat(summary.get("upcomingFrom").asText()).isEqualTo(future.toString());

        JsonNode history = ok(get("/api/public/policies/" + terms + "/versions"));
        assertThat(history).hasSize(2);
        assertThat(history.get(0).get("version").asInt()).isEqualTo(2);
        assertThat(history.get(0).get("upcoming").asBoolean()).isTrue();
        assertThat(history.get(0).get("current").asBoolean()).isFalse();
        assertThat(history.get(1).get("current").asBoolean()).isTrue();
        assertThat(history.get(1).has("body")).isFalse();
    }

    @Test
    void asOfPicksVersionEffectiveThen() throws Exception {
        String url = "/api/public/policies/" + terms;

        assertThat(ok(get(url).param("asOf", past.toString())).get("version").asInt())
                .isEqualTo(1);
        assertThat(ok(get(url).param("asOf", future.minusDays(1).toString()))
                        .get("version")
                        .asInt())
                .isEqualTo(1);
        assertThat(ok(get(url).param("asOf", future.toString())).get("version").asInt())
                .isEqualTo(2);
        assertThat(mvc.perform(get(url).param("asOf", past.minusDays(1).toString()))
                        .andReturn()
                        .getResponse()
                        .getStatus())
                .isEqualTo(404);
    }

    @Test
    void freelancerCannotReadAdminVersionByNumber() throws Exception {
        String freelancer = bearer(tokenFor(createUser("policy-freelancer", Role.FREELANCER, true)));

        var response = mvc.perform(
                        get("/api/public/policies/" + handbook + "/versions/1").header("Authorization", freelancer))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus()).isEqualTo(404);
        assertThat(response.getContentAsString()).doesNotContain("Body 1");
    }

    private void version(PolicyDocument document, int number, LocalDate from, Set<String> audiences) {
        versions.save(new PolicyVersion(
                document,
                number,
                from,
                "pending",
                "Change " + number,
                "Body " + number,
                "0".repeat(64),
                Instant.now(),
                audiences));
    }

    private JsonNode ok(MockHttpServletRequestBuilder request) throws Exception {
        var response = mvc.perform(request).andReturn().getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        return json.readTree(response.getContentAsByteArray());
    }

    private static List<String> slugs(JsonNode list) {
        List<String> result = new ArrayList<>();
        list.forEach(node -> result.add(node.get("slug").asText()));
        return result;
    }
}
