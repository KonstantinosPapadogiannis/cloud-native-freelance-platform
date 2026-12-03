package dit.hua.gr.backend.knowledge;

import java.util.regex.Pattern;

/** Removes contact and payment details from a question before it is stored. */
public final class QueryRedactor {

    private static final Pattern EMAIL = Pattern.compile("[\\p{L}\\p{N}._%+-]+@[\\p{L}\\p{N}-]+(\\.[\\p{L}\\p{N}-]+)+");

    /** Country code, check digits, then the account in groups of four or in one run. */
    private static final Pattern IBAN = Pattern.compile(
            "(?<![A-Za-z0-9])[A-Z]{2}\\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?\\d{1,3})?(?![A-Za-z0-9])",
            Pattern.CASE_INSENSITIVE);

    /** International numbers with + or 00, and ten-digit Greek mobiles and landlines. */
    private static final Pattern PHONE = Pattern.compile(
            "(?<![\\w.+])(?:" + "(?:\\+|00)\\d(?:[ .-]?\\d){7,13}" + "|(?:69|2\\d)(?:[ .-]?\\d){8}" + ")(?!\\d)");

    private QueryRedactor() {}

    public static String redact(String text) {
        String redacted = EMAIL.matcher(text).replaceAll("[email]");
        redacted = IBAN.matcher(redacted).replaceAll("[iban]");
        return PHONE.matcher(redacted).replaceAll("[phone]");
    }
}
