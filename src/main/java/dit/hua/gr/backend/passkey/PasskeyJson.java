package dit.hua.gr.backend.passkey;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.json.JsonMapper;
import java.io.IOException;
import org.springframework.security.web.webauthn.jackson.WebauthnJackson2Module;
import org.springframework.stereotype.Component;

/** WebAuthn's JSON form, kept to its own mapper so the rest of the API serializes as before. */
@Component
public class PasskeyJson {

    private final JsonMapper mapper =
            JsonMapper.builder().addModule(new WebauthnJackson2Module()).build();

    public JsonNode write(Object options) {
        return mapper.valueToTree(options);
    }

    public <T> T read(JsonNode credential, TypeReference<T> type) throws IOException {
        return mapper.readerFor(type).readValue(credential);
    }
}
