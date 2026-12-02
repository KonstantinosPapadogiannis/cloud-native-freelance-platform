package dit.hua.gr.backend.service;

import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.util.NameKeys;
import org.springframework.stereotype.Component;

/**
 * The names people see in place of a username: a client's display name and a freelancer's profile name.
 * Both are stored in one canonical form and must not pass for another account.
 */
@Component
public class DisplayNames {

    private final UserRepository users;
    private final FreelancerProfileRepository profiles;

    public DisplayNames(UserRepository users, FreelancerProfileRepository profiles) {
        this.users = users;
        this.profiles = profiles;
    }

    /** The name as it is stored and shown: NFKC, no invisible characters, one plain space between words. */
    public static String canonical(String name) {
        return NameKeys.canonical(name);
    }

    /**
     * Whether an account other than {@code userId} goes by a name that reads the same as {@code name} (see
     * {@link NameKeys}), as username, client display name or freelancer profile name.
     */
    public boolean takenByOther(Integer userId, String name) {
        String key = NameKeys.of(name);
        return users.otherAccountNamed(userId, key) || profiles.existsByDisplayNameKeyAndUserIdNot(key, userId);
    }

    /** Whether any account goes by a name that reads the same as {@code name}; for a new account. */
    public boolean takenByAnyone(String name) {
        String key = NameKeys.of(name);
        return users.anyAccountNamed(key) || profiles.existsByDisplayNameKey(key);
    }
}
