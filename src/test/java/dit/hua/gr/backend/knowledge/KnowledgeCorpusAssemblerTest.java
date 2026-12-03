package dit.hua.gr.backend.knowledge;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import dit.hua.gr.backend.knowledge.KnowledgeCorpusAssembler.IngestItem;
import dit.hua.gr.backend.knowledge.KnowledgeCorpusAssembler.IngestRequest;
import dit.hua.gr.backend.knowledge.KnowledgeCorpusAssembler.SectionQuestions;
import dit.hua.gr.backend.policy.PolicyDocument;
import dit.hua.gr.backend.policy.PolicyDocumentRepository;
import dit.hua.gr.backend.policy.PolicyRegistryLoader;
import dit.hua.gr.backend.policy.PolicyText;
import dit.hua.gr.backend.policy.PolicyVersion;
import dit.hua.gr.backend.policy.PolicyVersionRepository;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

class KnowledgeCorpusAssemblerTest {

    @TempDir
    Path dir;

    private final List<PolicyVersion> stored = new ArrayList<>();
    private final PolicyVersionRepository versions = mock(PolicyVersionRepository.class);

    @BeforeEach
    void repository() throws IOException {
        when(versions.findAllWithDocument()).thenAnswer(call -> List.copyOf(stored));
        write("questions.json", "{}");
    }

    @Test
    void assemblerSkipsDraftsAndCarriesAudiences() throws IOException {
        policy("reviews", 1, "published", "2026-01-01", "[SIGNED_IN, PUBLIC]");
        policy("reviews", 2, "draft", "2026-06-01", "[PUBLIC]");
        load();

        List<IngestItem> policies = items(assemble(), "policy");

        assertThat(policies).hasSize(1);
        IngestItem item = policies.get(0);
        assertThat(item.ref()).isEqualTo("reviews/1");
        assertThat(item.title()).isEqualTo("Τίτλος reviews");
        assertThat(item.url()).isEqualTo("/policies/reviews/v/1");
        assertThat(item.audiences()).containsExactly("PUBLIC", "SIGNED_IN");
        assertThat(item.effectiveFrom()).isEqualTo(LocalDate.of(2026, 1, 1));
        assertThat(item.effectiveTo()).isNull();
        assertThat(item.body()).startsWith("### REV-1.1");
    }

    @Test
    void indexedPolicyTextCarriesTheConfiguredContactAddress() throws IOException {
        write("policies/terms/1.md", """
                ---
                slug: terms
                title: Όροι
                version: 1
                status: published
                effective_from: 2026-01-01
                audiences: [PUBLIC]
                legal_review: pending
                change_summary: Αλλαγή.
                ---

                ### TERMS-1.1 Επικοινωνία
                Γράψτε στο {{CONTACT_EMAIL}}.
                """);
        load();

        assertThat(items(assemble(), "policy"))
                .singleElement()
                .satisfies(item -> assertThat(item.body()).contains("Γράψτε στο help@example.org."));
    }

    @Test
    void effectiveToIsNextVersionStart() throws IOException {
        policy("reviews", 1, "published", "2026-01-01", "[PUBLIC]");
        policy("reviews", 2, "published", "2026-06-01", "[PUBLIC]");
        policy("reviews", 3, "published", "2027-01-01", "[PUBLIC]");
        policy("terms", 1, "published", "2026-03-01", "[PUBLIC]");
        load();
        // The order of the rows must not matter.
        Collections.reverse(stored);

        assertThat(items(assemble(), "policy"))
                .extracting(IngestItem::ref, IngestItem::effectiveTo)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("reviews/1", LocalDate.of(2026, 6, 1)),
                        org.assertj.core.groups.Tuple.tuple("reviews/2", LocalDate.of(2027, 1, 1)),
                        org.assertj.core.groups.Tuple.tuple("reviews/3", null),
                        org.assertj.core.groups.Tuple.tuple("terms/1", null));
    }

    @Test
    void catalogueEntriesCarryRolesAndStepsAndExclusionsAreLeftOut() throws IOException {
        write("capabilities/client.yml", """
                - id: client.project.list
                  roles: [CLIENT]
                  title: Τα projects μου
                  route: /client/projects
                  steps: [Άνοιξε τα projects]
                - id: client.freelancer.view
                  roles: [CLIENT]
                  title: Προφίλ freelancer
                  route: /freelancers/:username
                  steps: [Άνοιξε το προφίλ]
                """);
        write("capabilities/exclusions.yml", """
                - key: route:/dev/ui
                  reason: Development page
                """);

        List<IngestItem> entries = items(assemble(), "capability");

        assertThat(entries)
                .extracting(IngestItem::ref)
                .containsExactly("client.freelancer.view", "client.project.list");
        // A route with a variable is no page a citation could open.
        assertThat(entries.get(0).url()).isEqualTo("/");
        IngestItem list = entries.get(1);
        assertThat(list.url()).isEqualTo("/client/projects");
        assertThat(list.title()).isEqualTo("Τα projects μου");
        assertThat(list.audiences()).containsExactly("CLIENT");
        assertThat(list.meta()).isEqualTo(Map.of("roles", List.of("CLIENT"), "steps", List.of("Άνοιξε τα projects")));
        assertThat(list.effectiveFrom()).isNull();
    }

    @Test
    void helpArticlesCarryTheirFrontMatterAndAlwaysApply() throws IOException {
        write("help/account/security.md", """
                ---
                id: account-security
                title: Ασφάλεια λογαριασμού
                audiences: [SIGNED_IN]
                routes: [/account/security]
                actions: []
                ---
                ## H-ACC-SEC-1 Κωδικός

                Αλλάζεις τον κωδικό σου.
                """);

        assertThat(items(assemble(), "help")).singleElement().satisfies(item -> {
            assertThat(item.ref()).isEqualTo("account-security");
            assertThat(item.title()).isEqualTo("Ασφάλεια λογαριασμού");
            assertThat(item.url()).isEqualTo("/account/security");
            assertThat(item.audiences()).containsExactly("SIGNED_IN");
            assertThat(item.effectiveFrom()).isEqualTo(LocalDate.of(1, 1, 1));
            assertThat(item.body()).startsWith("## H-ACC-SEC-1");
        });
    }

    @Test
    void corpusHashIsStableAndCoversMeta() throws IOException {
        policy("reviews", 1, "published", "2026-01-01", "[PUBLIC]");
        policy("terms", 1, "published", "2026-01-01", "[PUBLIC]");
        load();
        String entry = """
                - id: client.project.list
                  roles: [CLIENT]
                  title: Τα projects μου
                  steps: [%s]
                """;
        write("capabilities/client.yml", entry.formatted("Άνοιξε τα projects"));
        IngestRequest first = assemble();
        Collections.reverse(stored);

        assertThat(assemble().corpusHash()).isEqualTo(first.corpusHash()).matches("[0-9a-f]{64}");
        assertThat(first.model()).isEqualTo("test-model");

        write("capabilities/client.yml", entry.formatted("Πάτησε τα projects"));
        assertThat(assemble().corpusHash()).isNotEqualTo(first.corpusHash());
    }

    @Test
    void itemsCarryTheQuestionsOfTheirOwnSections() throws IOException {
        policy("reviews", 1, "published", "2026-01-01", "[PUBLIC]");
        policy("terms", 1, "published", "2026-01-01", "[PUBLIC]");
        load();
        write("capabilities/client.yml", """
                - id: client.project.list
                  roles: [CLIENT]
                  title: Τα projects μου
                  steps: [Άνοιξε τα projects]
                """);
        write("help/account/security.md", """
                ---
                id: account-security
                title: Ασφάλεια λογαριασμού
                audiences: [SIGNED_IN]
                routes: []
                actions: []
                ---
                ## H-ACC-SEC-1 Κωδικός

                Αλλάζεις τον κωδικό σου.
                """);
        write("questions.json", """
                {"reviews/1": {"REV-1.1": {"hash": "aaaa", "questions": ["Πότε κρίνω;"]}},
                 "account-security": {"H-ACC-SEC-1": {"hash": "bbbb", "questions": ["Πώς αλλάζω κωδικό;"]}}}
                """);

        IngestRequest request = assemble();

        assertThat(items(request, "policy"))
                .extracting(IngestItem::ref, IngestItem::questions)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(
                                "reviews/1", Map.of("REV-1.1", new SectionQuestions("aaaa", List.of("Πότε κρίνω;")))),
                        org.assertj.core.groups.Tuple.tuple("terms/1", Map.of()));
        assertThat(items(request, "help"))
                .singleElement()
                .satisfies(item -> assertThat(item.questions()).containsOnlyKeys("H-ACC-SEC-1"));
        assertThat(items(request, "capability"))
                .singleElement()
                .satisfies(item -> assertThat(item.questions()).isEmpty());
    }

    @Test
    void corpusHashCoversTheQuestions() throws IOException {
        policy("reviews", 1, "published", "2026-01-01", "[PUBLIC]");
        load();
        String file = """
                {"reviews/1": {"REV-1.1": {"hash": "aaaa", "questions": ["%s"]}}}
                """;
        write("questions.json", file.formatted("Πότε κρίνω;"));
        String first = assemble().corpusHash();

        write("questions.json", file.formatted("Πότε αξιολογώ;"));

        assertThat(assemble().corpusHash()).isNotEqualTo(first);
    }

    @Test
    void assemblyFailsWithoutAReadableQuestionsFile() throws IOException {
        write("questions.json", "not json");
        assertThatThrownBy(this::assemble).hasMessageContaining("questions.json");

        Files.delete(dir.resolve("questions.json"));
        assertThatThrownBy(this::assemble).hasMessageContaining("questions.json");
    }

    @Test
    void theBundledQuestionsFileIsOnTheClasspath() {
        assertThat(new PathMatchingResourcePatternResolver()
                        .getResource("classpath:knowledge/questions.json")
                        .exists())
                .isTrue();
    }

    private IngestRequest assemble() {
        var properties = new KnowledgeProperties(
                true, URI.create("http://knowledge:8000"), "key", "test-model", Duration.ofMinutes(5), 30, 180, 30);
        return new KnowledgeCorpusAssembler(
                        versions,
                        new PathMatchingResourcePatternResolver(),
                        properties,
                        new PolicyText("help@example.org"),
                        "file:" + dir + "/capabilities/*.yml",
                        "file:" + dir + "/help/**/*.md",
                        "file:" + dir + "/questions.json")
                .assemble();
    }

    private static List<IngestItem> items(IngestRequest request, String kind) {
        return request.items().stream().filter(item -> item.kind().equals(kind)).toList();
    }

    /** Runs the real registry loader over the temporary policy files and keeps what it stores. */
    private void load() {
        PolicyDocumentRepository documents = mock(PolicyDocumentRepository.class);
        when(documents.findBySlug(anyString())).thenReturn(Optional.empty());
        when(documents.save(any())).thenAnswer(call -> call.<PolicyDocument>getArgument(0));
        when(versions.findByDocumentSlugAndVersion(anyString(), org.mockito.ArgumentMatchers.anyInt()))
                .thenReturn(Optional.empty());
        when(versions.save(any())).thenAnswer(call -> {
            stored.add(call.getArgument(0));
            return call.getArgument(0);
        });
        new PolicyRegistryLoader(
                        documents,
                        versions,
                        new PathMatchingResourcePatternResolver(),
                        "file:" + dir + "/policies/*/*.md")
                .load();
    }

    private void policy(String slug, int version, String status, String from, String audiences) throws IOException {
        write("policies/" + slug + "/" + version + ".md", """
                ---
                slug: %s
                title: Τίτλος %s
                version: %d
                status: %s
                effective_from: %s
                audiences: %s
                legal_review: pending
                change_summary: Αλλαγή.
                ---

                ### REV-1.1 Όρος
                Κείμενο έκδοσης %d.
                """.formatted(
                        slug, slug, version, status, from, audiences, version));
    }

    private void write(String path, String text) throws IOException {
        Path file = dir.resolve(path);
        Files.createDirectories(file.getParent());
        Files.writeString(file, text);
    }
}
