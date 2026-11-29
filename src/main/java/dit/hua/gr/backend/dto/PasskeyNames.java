package dit.hua.gr.backend.dto;

import java.util.regex.Pattern;

/** A passkey name is shown in lists and quoted in mails, so it stays on one line. */
final class PasskeyNames {

    /** Control characters and the Unicode line and paragraph separators, with any space around them. */
    private static final Pattern BREAKS = Pattern.compile("\\s*[\\p{Cc}\\p{Zl}\\p{Zp}][\\s\\p{Cc}\\p{Zl}\\p{Zp}]*");

    private PasskeyNames() {
    }

    static String oneLine(String name) {
        return name == null ? null : BREAKS.matcher(name).replaceAll(" ").strip();
    }
}
