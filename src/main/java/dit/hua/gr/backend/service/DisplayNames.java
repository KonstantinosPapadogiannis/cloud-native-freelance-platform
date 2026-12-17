package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.util.NameKeys;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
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
    private final List<String> voiceUsernames;

    public DisplayNames(
            UserRepository users,
            FreelancerProfileRepository profiles,
            @Value("${app.voice.allowed-users:}") List<String> voiceUsernames) {
        this.users = users;
        this.profiles = profiles;
        this.voiceUsernames = voiceUsernames;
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

    /**
     * Whether signing up may not take {@code username}. Voice is given to usernames, and one is free again once its
     * account is deleted or renamed; only an admin can hand such a name to a new account.
     */
    public boolean reservedForSignUp(String username) {
        return voiceUsernames.stream().map(String::trim).anyMatch(username::equals);
    }

    private static boolean namedLike(User user, String name) {
        return NameKeys.sameName(user.getUsername(), name)
                || (user.getDisplayName() != null && NameKeys.sameName(user.getDisplayName(), name));
    }
}
