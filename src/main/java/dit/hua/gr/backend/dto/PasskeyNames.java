package dit.hua.gr.backend.dto;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** A passkey name is shown in lists and quoted in mails, so it stays on one line. */
final class PasskeyNames {

    /** A whole run of spaces, control characters and Unicode line and paragraph separators. */
    private static final Pattern RUNS = Pattern.compile("[\\s\\p{Cc}\\p{Zl}\\p{Zp}]++");

    private static final Pattern BREAK = Pattern.compile("[\\p{Cc}\\p{Zl}\\p{Zp}]");

    private PasskeyNames() {}

    /** Linear in the length of the name: it runs before the length is checked. */
    static String oneLine(String name) {
        if (name == null) {
            return null;
        }
        return RUNS.matcher(name)
                .replaceAll(run -> BREAK.matcher(run.group()).find() ? " " : Matcher.quoteReplacement(run.group()))
                .strip();
    }
}
