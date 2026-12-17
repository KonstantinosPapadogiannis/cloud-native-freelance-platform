package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.util.NameKeys;
import org.springframework.http.HttpStatus;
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
     * {@link NameKeys#sameName}), as username, client display name or freelancer profile name.
     */
    public boolean takenByOther(Integer userId, String name) {
        String key = NameKeys.of(name);
        return users.findByNameKey(key).stream()
                        .filter(user -> !user.getId().equals(userId))
                        .anyMatch(user -> namedLike(user, name))
                || profiles.findByDisplayNameKey(key).stream()
                        .filter(profile -> !profile.getUser().getId().equals(userId))
                        .anyMatch(profile -> NameKeys.sameName(profile.getDisplayName(), name));
    }

    /** Refuses a new name with a word that mixes alphabets (see {@link NameKeys#mixesScripts}). */
    public static void requireOneAlphabetPerWord(String name) {
        if (NameKeys.mixesScripts(name)) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorCode.NAME_MIXED_SCRIPTS,
                    "Each word of a name must be written in one alphabet");
        }
    }

    /** Whether any account goes by a name that reads the same as {@code name}; for a new account. */
    public boolean takenByAnyone(String name) {
        return takenByOther(null, name);
    }

    private static boolean namedLike(User user, String name) {
        return NameKeys.sameName(user.getUsername(), name)
                || (user.getDisplayName() != null && NameKeys.sameName(user.getDisplayName(), name));
    }
}
