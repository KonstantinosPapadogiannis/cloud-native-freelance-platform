package dit.hua.gr.backend.knowledge;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonFormat.Shape;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import dit.hua.gr.backend.policy.PolicyText;
import dit.hua.gr.backend.policy.PolicyVersion;
import dit.hua.gr.backend.policy.PolicyVersionRepository;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.ResourcePatternResolver;
import org.springframework.stereotype.Component;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/**
 * Collects what the knowledge service indexes: every published policy version of the registry, the help articles and
 * the capability catalogue, in the shape of its {@code /v1/ingest} request. Policy and help items carry the stored
 * search questions of their sections; the service decides which of them still fit the text.
 */
@Component
public class KnowledgeCorpusAssembler {

    public record IngestRequest(@JsonProperty("corpus_hash") String corpusHash, String model, List<IngestItem> items) {}

    public record IngestItem(
            String kind,
            String ref,
            String title,
            String url,
            List<String> audiences,

            @JsonProperty("effective_from") @JsonFormat(shape = Shape.STRING)
            LocalDate effectiveFrom,

            @JsonProperty("effective_to") @JsonFormat(shape = Shape.STRING)
            LocalDate effectiveTo,

            String body,
            Map<String, Object> meta,
            Map<String, SectionQuestions> questions) {}

    /** The questions a section answers and the hash of the text they were written from. */
    public record SectionQuestions(String hash, List<String> questions) {}

    /** Help articles describe the application as it is and have no versions: they apply on any date. */
    private static final LocalDate ALWAYS = LocalDate.of(1, 1, 1);

    /** Files of the catalogue directory that are not catalogue entries and so are not searched. */
    private static final Set<String> NOT_ENTRIES = Set.of("exclusions.yml", "availability.yml");

    private static final String HOME = "/";

    private final PolicyVersionRepository versions;
    private final ResourcePatternResolver resolver;
    private final KnowledgeProperties properties;
    private final PolicyText text;
    private final String capabilities;
    private final String help;
    private final String questions;
    private final ObjectMapper hashed;

    @Autowired
    public KnowledgeCorpusAssembler(
            PolicyVersionRepository versions,
            ResourcePatternResolver resolver,
            KnowledgeProperties properties,
            PolicyText text,
            @Value("${knowledge.capabilities.location:classpath*:knowledge/capabilities/*.yml}") String capabilities,
            @Value("${knowledge.help.location:classpath*:knowledge/help/**/*.md}") String help,
            @Value("${knowledge.questions.location:classpath:knowledge/questions.json}") String questions) {
        this.versions = versions;
        this.resolver = resolver;
        this.properties = properties;
        this.text = text;
        this.capabilities = capabilities;
        this.help = help;
        this.questions = questions;
        // The same corpus must always give the same bytes, whatever the application's JSON settings are.
        this.hashed = JsonMapper.builder()
                .addModule(new JavaTimeModule())
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
                .enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
                .build();
    }

    public IngestRequest assemble() {
        Map<String, Map<String, SectionQuestions>> asked = sectionQuestions();
        List<IngestItem> items = new ArrayList<>(policies(asked));
        items.addAll(helpArticles(asked));
        items.addAll(catalogue());
        items.sort(Comparator.comparing(IngestItem::kind).thenComparing(IngestItem::ref));
        return new IngestRequest(hash(items), properties.model(), List.copyOf(items));
    }

    /** A version stops applying on the day the next one of the same policy starts. */
    private List<IngestItem> policies(Map<String, Map<String, SectionQuestions>> asked) {
        Map<String, TreeMap<Integer, PolicyVersion>> bySlug = versions.findAllWithDocument().stream()
                .collect(Collectors.groupingBy(
                        v -> v.getDocument().getSlug(),
                        Collectors.toMap(PolicyVersion::getVersion, v -> v, (a, b) -> a, TreeMap::new)));
        List<IngestItem> items = new ArrayList<>();
        bySlug.forEach((slug, history) -> history.forEach((number, version) -> {
            var next = history.higherEntry(number);
            String ref = slug + "/" + number;
            items.add(new IngestItem(
                    "policy",
                    ref,
                    version.getDocument().getTitle(),
                    "/policies/" + slug + "/v/" + number,
                    version.getAudiences().stream().sorted().toList(),
                    version.getEffectiveFrom(),
                    next == null ? null : next.getValue().getEffectiveFrom(),
                    text.fill(version.getBody()),
                    Map.of(),
                    asked.getOrDefault(ref, Map.of())));
        }));
        return items;
    }

    private List<IngestItem> helpArticles(Map<String, Map<String, SectionQuestions>> asked) {
        List<IngestItem> items = new ArrayList<>();
        for (Resource file : files(help)) {
            String[] parts = text(file).split("(?m)^---\\s*$", 3);
            if (parts.length < 3 || !parts[0].isBlank()) {
                throw new IllegalStateException("Help article has no front matter: " + file.getDescription());
            }
            Map<String, Object> meta = yaml(parts[1]);
            List<String> routes = strings(meta.get("routes"));
            String ref = (String) meta.get("id");
            items.add(new IngestItem(
                    "help",
                    ref,
                    (String) meta.get("title"),
                    page(routes.isEmpty() ? null : routes.get(0)),
                    strings(meta.get("audiences")),
                    ALWAYS,
                    null,
                    parts[2].stripLeading(),
                    Map.of(),
                    asked.getOrDefault(ref, Map.of())));
        }
        return items;
    }

    private List<IngestItem> catalogue() {
        List<IngestItem> items = new ArrayList<>();
        for (Resource file : files(capabilities)) {
            if (NOT_ENTRIES.contains(file.getFilename())) {
                continue;
            }
            List<Map<String, Object>> entries = yaml(text(file));
            for (Map<String, Object> entry : entries) {
                List<String> roles = strings(entry.get("roles"));
                items.add(new IngestItem(
                        "capability",
                        (String) entry.get("id"),
                        (String) entry.get("title"),
                        page((String) entry.get("route")),
                        roles,
                        null,
                        null,
                        "",
                        Map.of("roles", roles, "steps", strings(entry.get("steps"))),
                        Map.of()));
            }
        }
        return items;
    }

    /** The stored questions by item ref and section id. The file ships with the application. */
    private Map<String, Map<String, SectionQuestions>> sectionQuestions() {
        try {
            return hashed.readValue(text(resolver.getResource(questions)), new TypeReference<>() {});
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Cannot parse " + questions, e);
        }
    }

    /** The page a citation opens; a route with a variable, or none, leads to the home page. */
    private static String page(String route) {
        return route == null || route.contains(":") ? HOME : route;
    }

    private Resource[] files(String location) {
        try {
            return resolver.getResources(location);
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot list " + location, e);
        }
    }

    private static String text(Resource file) {
        try {
            return file.getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot read " + file.getDescription(), e);
        }
    }

    private static <T> T yaml(String text) {
        return new Yaml(new SafeConstructor(new LoaderOptions())).load(text);
    }

    private static List<String> strings(Object list) {
        return list == null
                ? List.of()
                : ((List<?>) list).stream().map(String::valueOf).toList();
    }

    private String hash(List<IngestItem> items) {
        try {
            byte[] bytes = hashed.writeValueAsBytes(items);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (JsonProcessingException | NoSuchAlgorithmException e) {
            throw new IllegalStateException("Cannot hash the corpus", e);
        }
    }
}
