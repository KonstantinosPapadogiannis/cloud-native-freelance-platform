package dit.hua.gr.backend.policy;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.ResourcePatternResolver;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/**
 * Copies the published policy files into the database at startup. A version already stored is never rewritten: if
 * its file now hashes differently the application refuses to start, because a published text must not change.
 * Drafts are skipped.
 */
@Component
public class PolicyRegistryLoader {

    private final PolicyDocumentRepository documents;
    private final PolicyVersionRepository versions;
    private final ResourcePatternResolver resolver;
    private final String location;

    @Autowired
    public PolicyRegistryLoader(
            PolicyDocumentRepository documents,
            PolicyVersionRepository versions,
            ResourcePatternResolver resolver,
            @Value("${knowledge.policies.location:classpath*:knowledge/policies/*/*.md}") String location) {
        this.documents = documents;
        this.versions = versions;
        this.resolver = resolver;
        this.location = location;
    }

    /** First among the startup listeners: the knowledge ingestion reads what is stored here. */
    @EventListener(ApplicationReadyEvent.class)
    @Order(Ordered.HIGHEST_PRECEDENCE)
    @Transactional
    public void load() {
        try {
            for (Resource file : resolver.getResources(location)) {
                loadFile(file.getContentAsByteArray());
            }
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot read policy files from " + location, e);
        }
    }

    private void loadFile(byte[] bytes) {
        String text = new String(bytes, StandardCharsets.UTF_8);
        String[] parts = text.split("(?m)^---\\s*$", 3);
        if (parts.length < 3 || !parts[0].isBlank()) {
            throw new IllegalStateException("Policy file has no front matter");
        }
        Map<String, Object> meta = new Yaml(new SafeConstructor(new LoaderOptions())).load(parts[1]);
        String body = parts[2].stripLeading();
        String slug = (String) meta.get("slug");
        int version = (Integer) meta.get("version");
        if (!"published".equals(meta.get("status"))) {
            return;
        }
        String hash = sha256(bytes);
        var stored = versions.findByDocumentSlugAndVersion(slug, version);
        if (stored.isPresent()) {
            if (!stored.get().getSha256().equals(hash)) {
                throw new IllegalStateException("Published policy " + slug + " version " + version
                        + " changed after it was loaded; add a new version instead of editing it");
            }
            return;
        }
        PolicyDocument document = documents
                .findBySlug(slug)
                .orElseGet(() -> documents.save(new PolicyDocument(slug, (String) meta.get("title"))));
        versions.save(new PolicyVersion(
                document,
                version,
                toDate(meta.get("effective_from")),
                (String) meta.get("legal_review"),
                (String) meta.get("change_summary"),
                body,
                hash,
                Instant.now(),
                audiences(meta.get("audiences"), slug, version)));
    }

    private static LocalDate toDate(Object value) {
        // SnakeYAML hands a calendar date over as a Date at UTC midnight: read it in UTC, not in the JVM zone
        return value instanceof java.util.Date d
                ? d.toInstant().atZone(ZoneOffset.UTC).toLocalDate()
                : LocalDate.parse(String.valueOf(value));
    }

    private static Set<String> audiences(Object raw, String slug, int version) {
        Set<String> result = new HashSet<>();
        for (Object o : (List<?>) raw) {
            result.add(PolicyAudience.valueOf(String.valueOf(o)).name());
        }
        if (result.isEmpty()) {
            throw new IllegalStateException("Policy " + slug + " version " + version + " has no audience");
        }
        return result;
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
