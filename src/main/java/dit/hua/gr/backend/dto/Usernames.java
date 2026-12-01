package dit.hua.gr.backend.dto;

/**
 * What a username may contain. Usernames appear in URL paths and in the admin's tools, so path and query characters
 * are out; letters of any script, digits, spaces, dots, underscores and dashes are in, starting and ending with a
 * letter or digit.
 */
public final class Usernames {

    public static final String PATTERN = "^[\\p{L}\\p{N}](?:[\\p{L}\\p{M}\\p{N} ._-]*[\\p{L}\\p{M}\\p{N}])?$";
    public static final String MESSAGE = "may contain letters, digits, spaces, dots, underscores and dashes";

    private Usernames() {
    }
}
