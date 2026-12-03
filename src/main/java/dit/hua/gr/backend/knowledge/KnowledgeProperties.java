package dit.hua.gr.backend.knowledge;

import java.net.URI;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The knowledge service. {@code model} is a key of {@code knowledge/models.lock}. {@code ingestTimeout} bounds one
 * ingestion, which embeds the whole corpus before it answers. A logged search keeps its user for
 * {@code logIdentifiableDays} and is deleted after {@code logRetentionDays}; the privacy policy states both.
 */
@ConfigurationProperties("knowledge")
public record KnowledgeProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue("http://knowledge:8000") URI url,
        @DefaultValue("") String serviceKey,
        @DefaultValue("onnx-community/bge-m3-ONNX") String model,
        @DefaultValue("PT5M") Duration ingestTimeout,
        @DefaultValue("30") int logIdentifiableDays,
        @DefaultValue("180") int logRetentionDays,
        @DefaultValue("30") int maxSearchesPerMinute) {

    /** The service key stays out of logs. */
    @Override
    public String toString() {
        return "KnowledgeProperties[enabled=" + enabled + ", url=" + url + ", model=" + model + "]";
    }
}
