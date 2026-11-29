package dit.hua.gr.backend.policy;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Fills the values a policy text takes from configuration. The stored text and its hash keep the placeholder, so
 * changing the address does not change a published version.
 */
@Component
public class PolicyText {

    private final String contactEmail;

    public PolicyText(@Value("${app.contact-email}") String contactEmail) {
        this.contactEmail = contactEmail;
    }

    public String fill(String body) {
        return body.replace("{{CONTACT_EMAIL}}", contactEmail);
    }
}
