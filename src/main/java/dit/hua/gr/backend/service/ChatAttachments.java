package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Arrays;
import java.util.Locale;
import org.springframework.http.HttpStatus;
import org.springframework.web.multipart.MultipartFile;

/** What a chat accepts as a file, and the name it keeps. Application CVs follow the same rule. */
public final class ChatAttachments {
    static final long MAX_BYTES = 5L * 1024 * 1024;
    private static final int MAX_NAME = 120;

    /** The extension and the first bytes must agree; the client's content type is never read. */
    private enum Type {
        PDF("application/pdf", new byte[] {'%', 'P', 'D', 'F', '-'}, "pdf"),
        DOCX(
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                new byte[] {'P', 'K', 3, 4},
                "docx"),
        JPEG("image/jpeg", new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF}, "jpg", "jpeg"),
        PNG("image/png", new byte[] {(byte) 0x89, 'P', 'N', 'G'}, "png");

        private final String mediaType;
        private final byte[] magic;
        private final String[] extensions;

        Type(String mediaType, byte[] magic, String... extensions) {
            this.mediaType = mediaType;
            this.magic = magic;
            this.extensions = extensions;
        }
    }

    public record Checked(String name, String contentType, String extension) {}

    private ChatAttachments() {}

    public static Checked check(MultipartFile file) {
        if (file.isEmpty() || file.getSize() > MAX_BYTES) {
            throw invalid("The file is empty or larger than 5 MB");
        }
        String name = cleanName(file.getOriginalFilename());
        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        byte[] head;
        try (InputStream in = file.getInputStream()) {
            head = in.readNBytes(8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        for (Type type : Type.values()) {
            if (Arrays.asList(type.extensions).contains(extension)
                    && head.length >= type.magic.length
                    && Arrays.equals(head, 0, type.magic.length, type.magic, 0, type.magic.length)) {
                return new Checked(name, type.mediaType, type.extensions[0]);
            }
        }
        throw invalid("Only PDF, DOCX, JPG and PNG files are accepted");
    }

    /** The last path segment without control or invisible formatting characters, at most 120 long. */
    private static String cleanName(String original) {
        String name = original == null ? "" : original;
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1)
                .replaceAll("[\\p{Cc}\\p{Cf}]", "")
                .strip();
        int dot = name.lastIndexOf('.');
        if (dot < 1) {
            throw invalid("The file needs a name and an extension");
        }
        if (name.length() <= MAX_NAME) {
            return name;
        }
        String suffix = name.substring(dot);
        if (suffix.length() > 10) {
            throw invalid("Only PDF, DOCX, JPG and PNG files are accepted");
        }
        int end = MAX_NAME - suffix.length();
        if (Character.isHighSurrogate(name.charAt(end - 1))) {
            end--;
        }
        return name.substring(0, end) + suffix;
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.INVALID_ATTACHMENT, message);
    }
}
