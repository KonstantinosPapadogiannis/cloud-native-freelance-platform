package dit.hua.gr.backend.oauth;

/** A provider answered with something that cannot be trusted or used. Messages never carry codes or tokens. */
public class OAuthProviderException extends RuntimeException {

    public OAuthProviderException(String message) {
        super(message);
    }

    public OAuthProviderException(String message, Throwable cause) {
        super(message, cause);
    }
}
