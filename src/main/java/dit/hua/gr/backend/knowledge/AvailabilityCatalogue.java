package dit.hua.gr.backend.knowledge;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.model.Role;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/** The actions with a runtime check and what to tell the user about each answer: {@code availability.yml}. */
@Component
public class AvailabilityCatalogue {

    public record Reason(@JsonProperty("next_step") String nextStep, List<String> clauses) {}

    public record Action(
            String id,
            Set<Role> roles,
            List<String> clauses,
            @JsonProperty("next_step") String nextStep,
            Map<String, Reason> reasons) {}

    private final Map<String, Action> byId = new LinkedHashMap<>();

    public AvailabilityCatalogue(ObjectMapper mapper) {
        try (InputStream in = new ClassPathResource("knowledge/capabilities/availability.yml").getInputStream()) {
            Object parsed = new Yaml(new SafeConstructor(new LoaderOptions())).load(in);
            mapper.convertValue(parsed, new TypeReference<List<Action>>() {})
                    .forEach(action -> byId.put(action.id(), action));
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot read knowledge/capabilities/availability.yml", e);
        }
    }

    /** The action with this id, or null. */
    public Action find(String id) {
        return byId.get(id);
    }
}
