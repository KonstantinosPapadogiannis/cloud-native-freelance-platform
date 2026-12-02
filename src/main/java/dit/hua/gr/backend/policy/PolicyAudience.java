package dit.hua.gr.backend.policy;

/** Who may read a policy version. The visibility of each role is defined in {@code docs/capabilities/audiences.json}. */
public enum PolicyAudience {
    PUBLIC,
    SIGNED_IN,
    CLIENT,
    FREELANCER,
    ADMIN
}
