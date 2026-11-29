package dit.hua.gr.backend.passkey;

import java.net.URI;
import java.util.Locale;

/**
 * The identity passkeys are bound to, derived from the public base URL: the host is the relying party id, and
 * ceremonies are accepted only from its origin. Changing the domain means registering passkeys again.
 */
public record RelyingParty(String id, String origin) {

    public static RelyingParty from(String baseUrl) {
        URI uri = URI.create(baseUrl);
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        int port = uri.getPort();
        boolean implied = port == -1 || port == ("https".equals(scheme) ? 443 : 80);
        return new RelyingParty(host, scheme + "://" + host + (implied ? "" : ":" + port));
    }
}
