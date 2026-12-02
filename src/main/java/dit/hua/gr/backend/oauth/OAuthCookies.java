package dit.hua.gr.backend.oauth;

import dit.hua.gr.backend.config.MailSettings;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/** The two short-lived cookies of a provider sign-in. Scripts cannot read them and other sites cannot post them. */
@Component
public class OAuthCookies {

    /** Binds a trip to the browser that started it. */
    public static final String FLOW = "eh_oauth_flow";
    /** Holds the one-time code until the frontend exchanges it. */
    public static final String TICKET = "eh_oauth_ticket";

    private final boolean secure;

    public OAuthCookies(MailSettings settings) {
        this.secure = settings.link("/").regionMatches(true, 0, "https:", 0, 6);
    }

    public void set(HttpServletResponse response, String name, String value, Duration maxAge) {
        response.addHeader(
                HttpHeaders.SET_COOKIE,
                ResponseCookie.from(name, value)
                        .httpOnly(true)
                        .secure(secure)
                        .sameSite("Lax")
                        .path("/api/oauth")
                        .maxAge(maxAge)
                        .build()
                        .toString());
    }

    public void clear(HttpServletResponse response, String name) {
        set(response, name, "", Duration.ZERO);
    }
}
