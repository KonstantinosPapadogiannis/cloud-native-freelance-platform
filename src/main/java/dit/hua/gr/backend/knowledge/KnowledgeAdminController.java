package dit.hua.gr.backend.knowledge;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/knowledge")
public class KnowledgeAdminController {

    private final KnowledgeIngestionClient client;

    public KnowledgeAdminController(KnowledgeIngestionClient client) {
        this.client = client;
    }

    /** Accepts a new ingestion; the index is rebuilt after the answer, and only if the corpus or model changed. */
    @PostMapping("/reindex")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void reindex() {
        if (!client.ready()) {
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    ErrorCode.KNOWLEDGE_UNAVAILABLE,
                    "The knowledge service is not available");
        }
        client.requestIngestion();
    }
}
