package dit.hua.gr.backend.util;

import com.ibm.icu.lang.UCharacter;
import com.ibm.icu.text.Normalizer2;
import com.ibm.icu.text.SpoofChecker;
import java.text.Normalizer;
import java.util.BitSet;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * When two names are the same name to a reader. Usernames, client display names and freelancer profile names are
 * compared through a key that ignores case, accents, invisible characters, spacing, and letters that look alike
 * across scripts (a Latin E in place of a Greek Ε, a Cyrillic а in place of a Latin a), following the confusable
 * skeleton of Unicode TR #39.
 *
 * <p>The skeleton alone reads every i as l, because a capital I looks like a small l. So the key only picks the
 * candidates, and {@link #sameName} decides: there a small i stays i, and a capital I reads as i or as l.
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

    // Stands in a reading for a letter that looks like i and like l: a capital I.
    private static final char EITHER = '\uE000';
    private static final Pattern WORDS = Pattern.compile("[\\p{L}\\p{M}]+");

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

    /** The comparison key of a name; empty for a missing or blank name. Equal for every {@link #sameName} pair. */
    public static String of(String name) {
        return skeletonOf(canonical(name));
    }

    /** Whether two names read as the same name. Narrower than equal keys, which also take every i for an l. */
    public static boolean sameName(String a, String b) {
        if (!of(a).equals(of(b))) {
            return false;
        }
        String first = reading(a);
        String second = reading(b);
        if (first.length() != second.length()) {
            return false;
        }
        for (int i = 0; i < first.length(); i++) {
            char x = first.charAt(i);
            char y = second.charAt(i);
            if (x != y && !(x == EITHER && (y == 'i' || y == 'l')) && !(y == EITHER && (x == 'i' || x == 'l'))) {
                return false;
            }
        }
        return true;
    }

    /** The key of a name with its letters i and capital I left for {@link #sameName} to compare. */
    private static String reading(String name) {
        String text = canonical(name);
        BitSet inCapitals = smallLsInCapitalWords(text);
        StringBuilder reading = new StringBuilder();
        int from = 0;
        for (int i = 0; i < text.length(); i += Character.charCount(text.codePointAt(i))) {
            int letter = text.codePointAt(i);
            String base =
                    MARKS.matcher(NFD.normalize(Character.toString(letter))).replaceAll("");
            String looksLike = base.isEmpty() ? "" : SKELETONS.getSkeleton(base);
            char read;
            if (inCapitals.get(i) || (Character.isUpperCase(letter) && looksLike.equals("l"))) {
                read = EITHER;
            } else if (looksLike.equals("i")) {
                read = 'i';
            } else {
                continue;
            }
            reading.append(skeletonOf(text.substring(from, i))).append(read);
            from = i + Character.charCount(letter);
        }
        return reading.append(skeletonOf(text.substring(from))).toString();
    }

    /** Where a small l sits in a word otherwise written in capitals, and so passes for a capital I. */
    private static BitSet smallLsInCapitalWords(String text) {
        BitSet found = new BitSet();
        Matcher word = WORDS.matcher(text);
        while (word.find()) {
            String letters = word.group();
            if (letters.codePoints().filter(Character::isUpperCase).count() >= 2
                    && letters.codePoints().filter(Character::isLowerCase).allMatch(c -> c == 'l')) {
                for (int i = word.start(); i < word.end(); i++) {
                    if (text.charAt(i) == 'l') {
                        found.set(i);
                    }
                }
            }
        }
        return found;
    }

    private static String skeletonOf(String text) {
        String folded = UCharacter.foldCase(text, true);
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
