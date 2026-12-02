package dit.hua.gr.backend.config;

import jakarta.mail.internet.AddressException;
import jakarta.mail.internet.InternetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Sender, contact address and public base URL of outgoing emails; invalid values stop the application at startup. */
@Component
public class MailSettings {

    private final String baseUrl;
    private final String from;
    private final String contactEmail;

    public MailSettings(
            @Value("${app.base-url}") String baseUrl,
            @Value("${app.mail.from}") String from,
            @Value("${app.contact-email}") String contactEmail) {
        this.baseUrl = validBaseUrl(baseUrl.strip());
        this.from = validAddress("APP_MAIL_FROM", from);
        this.contactEmail = validAddress("CONTACT_EMAIL", contactEmail);
    }

    public String from() {
        return from;
    }

    /** Where users write to the operator, for example to appeal a revoked approval. */
    public String contactEmail() {
        return contactEmail;
    }

    /** Absolute frontend URL for a path that starts with "/". */
    public String link(String path) {
        return baseUrl + path;
    }

    private static String validBaseUrl(String value) {
        try {
            URI uri = new URI(value);
            boolean web = "http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme());
            if (web && uri.getHost() != null && uri.getQuery() == null && uri.getFragment() == null) {
                return value.replaceAll("/+$", "");
            }
        } catch (URISyntaxException e) {
            throw new IllegalStateException(baseUrlError(value), e);
        }
        throw new IllegalStateException(baseUrlError(value));
    }

    private static String baseUrlError(String value) {
        return "APP_BASE_URL must be an http(s) URL without query or fragment, got: '" + value + "'";
    }

    private static String validAddress(String variable, String value) {
        try {
            new InternetAddress(value, true);
            return value;
        } catch (AddressException e) {
            throw new IllegalStateException(variable + " must be a single email address, got: '" + value + "'", e);
        }
    }
}
