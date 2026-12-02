package dit.hua.gr.backend.config;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Separates the assistant service from the browser: both send the user's JWT, but only the service
 * knows the shared key, so only it can write messages and actions.
 */
@Component
public class AssistantKeyGuard {

    public static final String HEADER = "X-Assistant-Key";

    private final byte[] key;

    public AssistantKeyGuard(@Value("${app.assistant.internal-key:}") String key) {
        this.key = key.getBytes(StandardCharsets.UTF_8);
    }

    /** Constant-time comparison; with no configured key nothing matches. */
    public boolean matches(String presented) {
        return key.length > 0
                && presented != null
                && MessageDigest.isEqual(key, presented.getBytes(StandardCharsets.UTF_8));
    }

    public void require(String presented) {
        if (!matches(presented)) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    ErrorCode.ASSISTANT_KEY_REQUIRED,
                    "Only the assistant service may call this endpoint");
        }
    }
}
