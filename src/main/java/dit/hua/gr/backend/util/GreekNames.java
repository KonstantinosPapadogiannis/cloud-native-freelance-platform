package dit.hua.gr.backend.util;

import java.util.regex.Pattern;

/** Greek vocative of a person's name, for greetings ("Γεια σου, Αντώνη Δημητριάδη"). */
public final class GreekNames {

    private static final Pattern GREEK_NAME =
            Pattern.compile("[\\p{IsGreek}-]+(\\s+[\\p{IsGreek}-]+){0,2}");
    private static final Pattern MASCULINE = Pattern.compile("(?iu).+(ης|ής|ας|άς|ος|ός)");
    private static final String VOWELS = "αεηιουωάέήίόύώϊϋΐΰ";
    private static final String ACCENTED = "άέήίόύώΐΰ";

    private GreekNames() {}

    /**
     * Only a Greek name whose first word is masculine changes. Feminine names, business names,
     * usernames and names in Latin script come back as they are.
     */
    public static String vocative(String name) {
        if (name == null) {
            return null;
        }
        String trimmed = name.strip();
        if (!GREEK_NAME.matcher(trimmed).matches()) {
            return name;
        }
        String[] words = trimmed.split("\\s+");
        if (!MASCULINE.matcher(words[0]).matches()) {
            return name;
        }
        for (int i = 0; i < words.length; i++) {
            words[i] = word(words[i]);
        }
        return String.join(" ", words);
    }

    private static String word(String word) {
        if (!MASCULINE.matcher(word).matches()) {
            return word;
        }
        String stem = word.substring(0, word.length() - 1);
        String lower = word.toLowerCase();
        if (lower.endsWith("ός")) {
            return word.substring(0, word.length() - 2) + "έ";
        }
        if (!lower.endsWith("ος")) {
            return stem;
        }
        // -ος: stress on the second to last syllable gives -ο (Νίκο), further back gives -ε (Αλέξανδρε).
        String head = lower.substring(0, lower.length() - 2);
        int stress = -1;
        for (int i = 0; i < head.length(); i++) {
            if (ACCENTED.indexOf(head.charAt(i)) >= 0) {
                stress = i;
            }
        }
        if (stress < 0) {
            return word;
        }
        boolean syllableBetween = head.substring(stress + 1).chars().anyMatch(c -> VOWELS.indexOf(c) >= 0);
        return word.substring(0, word.length() - 2) + (syllableBetween ? "ε" : "ο");
    }
}
