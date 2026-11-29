package dit.hua.gr.backend.knowledge;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

import java.net.URI;
import java.time.Duration;

/**
 * The knowledge service. {@code model} is a key of {@code knowledge/models.lock}. {@code ingestTimeout} bounds one
 * ingestion, which embeds the whole corpus before it answers.
 */
@ConfigurationProperties("knowledge")
public record KnowledgeProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue("http://knowledge:8000") URI url,
        @DefaultValue("") String serviceKey,
        @DefaultValue("onnx-community/bge-m3-ONNX") String model,
        @DefaultValue("PT5M") Duration ingestTimeout) {

    /** The service key stays out of logs. */
    @Override
    public String toString() {
        return "KnowledgeProperties[enabled=" + enabled + ", url=" + url + ", model=" + model + "]";
    }
}
