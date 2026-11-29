package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.oauth.OAuthProviders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Sign-in with an external provider. */
@RestController
public class OAuthController {

    public record ProviderView(String id, String name) {
    }

    private final OAuthProviders providers;

    public OAuthController(OAuthProviders providers) {
        this.providers = providers;
    }

    @GetMapping("/api/public/auth/providers")
    public List<ProviderView> providers() {
        return providers.configured().stream()
                .map(c -> new ProviderView(c.provider().slug(), c.provider().displayName()))
                .toList();
    }
}
