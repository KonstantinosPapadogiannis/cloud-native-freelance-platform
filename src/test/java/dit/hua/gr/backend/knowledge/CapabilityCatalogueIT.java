package dit.hua.gr.backend.knowledge;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.support.ApiTestBase;
import java.io.IOException;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/**
 * Keeps the capability catalogue in step with the API. Endpoints are written as
 * {@code "METHOD /path/{variable}"}, exactly as the controller declares them;
 * in {@code exclusions.yml} the same string follows the {@code endpoint:} prefix.
 */
class CapabilityCatalogueIT extends ApiTestBase {

    private static final Path CAPABILITIES = Path.of("docs", "capabilities");
    private static final String EXCLUSIONS_FILE = "exclusions.yml";
    private static final String ENDPOINT_PREFIX = "endpoint:";
    private static final Set<RequestMethod> MUTATING =
            Set.of(RequestMethod.POST, RequestMethod.PUT, RequestMethod.PATCH, RequestMethod.DELETE);

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping handlerMapping;

    @Test
    void everyMutatingEndpointIsCatalogued() throws IOException {
        Set<String> missing = mutatingEndpoints();
        missing.removeAll(cataloguedEndpoints());
        missing.removeAll(excludedEndpoints());

        assertThat(missing)
                .withFailMessage(
                        "%d mutating endpoints are neither in docs/capabilities/*.yml nor in %s:%n%s",
                        missing.size(), EXCLUSIONS_FILE, String.join(System.lineSeparator(), missing))
                .isEmpty();
    }

    @Test
    void everyCataloguedEndpointExists() throws IOException {
        Set<String> unknown = cataloguedEndpoints();
        unknown.addAll(excludedEndpoints());
        unknown.removeAll(allEndpoints());

        assertThat(unknown)
                .withFailMessage(
                        "docs/capabilities names endpoints that no controller serves:%n%s",
                        String.join(System.lineSeparator(), unknown))
                .isEmpty();
    }

    private Set<String> mutatingEndpoints() {
        Set<String> endpoints = allEndpoints();
        endpoints.removeIf(endpoint -> MUTATING.stream().noneMatch(method -> endpoint.startsWith(method.name() + " ")));
        return endpoints;
    }

    private Set<String> allEndpoints() {
        Set<String> endpoints = new TreeSet<>();
        handlerMapping.getHandlerMethods().forEach((info, handler) -> {
            if (!isApplicationController(handler.getBeanType())) {
                return;
            }
            Set<RequestMethod> methods = info.getMethodsCondition().getMethods();
            // A mapping without a method answers every method, the mutating ones included.
            Set<RequestMethod> served = methods.isEmpty() ? Set.of(RequestMethod.values()) : methods;
            for (String pattern : info.getPatternValues()) {
                served.forEach(method -> endpoints.add(method.name() + " " + pattern));
            }
        });
        return endpoints;
    }

    private static boolean isApplicationController(Class<?> type) {
        // Leaves out framework controllers and the ones the tests add.
        return type.getPackageName().startsWith("dit.hua.gr.backend")
                && !type.getProtectionDomain()
                        .getCodeSource()
                        .getLocation()
                        .getPath()
                        .contains("test-classes");
    }

    private static Set<String> cataloguedEndpoints() throws IOException {
        Set<String> endpoints = new TreeSet<>();
        List<Path> files;
        try (Stream<Path> listed = Files.list(CAPABILITIES)) {
            files = listed.filter(file -> file.toString().endsWith(".yml"))
                    .filter(file -> !file.endsWith(EXCLUSIONS_FILE))
                    .sorted()
                    .toList();
        }
        for (Path file : files) {
            for (Map<?, ?> entry : readList(file)) {
                if (entry.get("endpoint") instanceof String endpoint) {
                    endpoints.add(endpoint);
                }
            }
        }
        return endpoints;
    }

    private static Set<String> excludedEndpoints() throws IOException {
        Set<String> endpoints = new TreeSet<>();
        for (Map<?, ?> entry : readList(CAPABILITIES.resolve(EXCLUSIONS_FILE))) {
            if (entry.get("key") instanceof String key && key.startsWith(ENDPOINT_PREFIX)) {
                endpoints.add(key.substring(ENDPOINT_PREFIX.length()).strip());
            }
        }
        return endpoints;
    }

    private static List<Map<?, ?>> readList(Path file) throws IOException {
        try (Reader reader = Files.newBufferedReader(file)) {
            Object content = new Yaml(new SafeConstructor(new LoaderOptions())).load(reader);
            assertThat(content).as("%s must hold a YAML list", file).isInstanceOf(List.class);
            List<Map<?, ?>> entries = new ArrayList<>();
            for (Object item : (List<?>) content) {
                assertThat(item).as("every item of %s", file).isInstanceOf(Map.class);
                entries.add((Map<?, ?>) item);
            }
            return entries;
        }
    }
}
