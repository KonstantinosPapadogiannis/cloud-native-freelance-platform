package dit.hua.gr.backend.oauth;

/**
 * Who signed in at a provider.
 *
 * @param subject       the provider's permanent identifier; the only thing an account is recognised by
 * @param email         what the provider reported, or null
 * @param emailVerified true only when the provider vouches for that address
 */
public record ProviderIdentity(OAuthProvider provider, String subject, String email, boolean emailVerified) {
}
