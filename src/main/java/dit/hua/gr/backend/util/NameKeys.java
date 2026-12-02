package dit.hua.gr.backend.util;

import com.ibm.icu.lang.UCharacter;
import com.ibm.icu.text.Normalizer2;
import com.ibm.icu.text.SpoofChecker;
import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * When two names are the same name to a reader. Usernames, client display names and freelancer profile names are
 * compared through a key that ignores case, accents, invisible characters, spacing, and letters that look alike
 * across scripts (a Latin E in place of a Greek Ε, a Cyrillic а in place of a Latin a), following the confusable
 * skeleton of Unicode TR #39.
 *
 * <p>Keys depend on ICU's confusable data: after an ICU upgrade, stored keys must be computed again.
 */
public final class NameKeys {

    /** One character can grow to 18 (U+FDFA), and names have at most 80. */
    public static final int MAX_LENGTH = 1500;

    // Format characters such as zero-width spaces, and runs of any kind of space.
    private static final Pattern INVISIBLE = Pattern.compile("\\p{Cf}+");
    private static final Pattern SPACES = Pattern.compile("[\\p{Z}\\s]+");
    private static final Pattern MARKS = Pattern.compile("\\p{M}+");
    private static final Normalizer2 NFD = Normalizer2.getNFDInstance();
    // Checking one name only reads the checker's data, so one checker serves every thread.
    private static final SpoofChecker SKELETONS = new SpoofChecker.Builder().build();
    private static final Pattern NOT_LETTERS = Pattern.compile("[^\\p{L}\\p{M}]+");
    private static final SpoofChecker SCRIPTS = new SpoofChecker.Builder()
            .setChecks(SpoofChecker.RESTRICTION_LEVEL)
            .setRestrictionLevel(SpoofChecker.RestrictionLevel.HIGHLY_RESTRICTIVE)
            .build();

    private NameKeys() {}

    /** The name as it is stored and shown: NFKC, no invisible characters, one plain space between words. */
    public static String canonical(String name) {
        if (name == null) {
            return "";
        }
        String folded = Normalizer.normalize(name, Normalizer.Form.NFKC);
        folded = INVISIBLE.matcher(folded).replaceAll("");
        return SPACES.matcher(folded).replaceAll(" ").strip();
    }

    /** The comparison key of a name; empty for a missing or blank name. */
    public static String of(String name) {
        String folded = UCharacter.foldCase(canonical(name), true);
        String bare = MARKS.matcher(NFD.normalize(folded)).replaceAll("");
        // Capitals first: Greek, Latin and Cyrillic capitals look alike far more often than small letters do,
        // and a folded small letter would lose that (ν is not v, but Ν is N).
        String key = fold(SKELETONS.getSkeleton(UCharacter.toUpperCase(Locale.ROOT, bare)));
        // Then the small letters, for look-alikes such as rn for m.
        return fold(SKELETONS.getSkeleton(key));
    }

    /**
     * Whether a word of the name mixes alphabets, such as a Latin i inside a Greek word. Words are runs of letters,
     * so digits and punctuation do not count, and a name may still have words in different alphabets
     * ("Γιώργος Smith"). Uses the highly restrictive level of TR #39.
     */
    public static boolean mixesScripts(String name) {
        for (String word : NOT_LETTERS.split(canonical(name))) {
            if (!word.isEmpty() && SCRIPTS.failsChecks(word)) {
                return true;
            }
        }
        return false;
    }

    private static String fold(String s) {
        return UCharacter.foldCase(s, true);
    }
}
