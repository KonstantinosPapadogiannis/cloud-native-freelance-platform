package dit.hua.gr.backend.policy;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.model.Role;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Map;
import java.util.Set;

/** Which audiences a caller may read. Single source: {@code audiences.json} (docs/capabilities, packed as knowledge/). */
@Component
public class Audiences {

    private static final String ANONYMOUS = "ANONYMOUS";

    private final Map<String, Set<String>> byCaller;

    public Audiences(ObjectMapper mapper) {
        try (InputStream in = new ClassPathResource("knowledge/audiences.json").getInputStream()) {
            this.byCaller = mapper.readValue(in, new TypeReference<Map<String, Set<String>>>() { });
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot read knowledge/audiences.json", e);
        }
    }

    /** Audiences visible to the role; {@code null} means an anonymous caller. */
    public Set<String> visibleTo(Role roleOrNull) {
        return byCaller.get(roleOrNull == null ? ANONYMOUS : roleOrNull.name());
    }
}
