package dit.hua.gr.backend.service;

import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.text.Normalizer;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * The names people see in place of a username: a client's display name and a freelancer's profile name.
 * Both are stored in one canonical form and must not pass for another account.
 */
@Component
public class DisplayNames {

    // Format characters such as zero-width spaces, and runs of any kind of space.
    private static final Pattern INVISIBLE = Pattern.compile("\\p{Cf}+");
    private static final Pattern SPACES = Pattern.compile("[\\p{Z}\\s]+");

    private final UserRepository users;
    private final FreelancerProfileRepository profiles;

    public DisplayNames(UserRepository users, FreelancerProfileRepository profiles) {
        this.users = users;
        this.profiles = profiles;
    }

    /** The name as it is stored and compared: NFKC, no invisible characters, one plain space between words. */
    public static String canonical(String name) {
        if (name == null) {
            return "";
        }
        String folded = Normalizer.normalize(name, Normalizer.Form.NFKC);
        folded = INVISIBLE.matcher(folded).replaceAll("");
        return SPACES.matcher(folded).replaceAll(" ").strip();
    }

    /**
     * Whether an account other than {@code userId} goes by {@code name}, as username, client display name
     * or freelancer profile name, ignoring case. Expects a canonical name.
     */
    public boolean takenByOther(Integer userId, String name) {
        return users.otherAccountNamed(userId, name)
                || profiles.existsByDisplayNameIgnoreCaseAndUserIdNot(name, userId);
    }
}
