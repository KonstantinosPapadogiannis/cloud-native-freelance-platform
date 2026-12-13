package dit.hua.gr.backend.voice;

import org.springframework.http.HttpStatus;

/**
 * A voice request that cannot be served. The browser gets the code and goes on with text. The message is for the log
 * and holds metadata only: never text, audio, the key or the voice ID. No cause is kept, because the cause of a failed
 * upstream call names its URL, and that URL holds the voice ID.
 */
public class VoiceException extends RuntimeException {

    /** The {@code code} of the problem detail, as {@code VOICE_} plus the name, and its HTTP status. */
    public enum Code {
        BAD_REQUEST(HttpStatus.BAD_REQUEST),
        NOT_ALLOWED(HttpStatus.FORBIDDEN),
        RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS),
        BUDGET(HttpStatus.TOO_MANY_REQUESTS),
        QUOTA(HttpStatus.SERVICE_UNAVAILABLE),
        UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE),
        TIMEOUT(HttpStatus.GATEWAY_TIMEOUT);

        private final HttpStatus status;

        Code(HttpStatus status) {
            this.status = status;
        }

        public HttpStatus status() {
            return status;
        }

        public String wireCode() {
            return "VOICE_" + name();
        }
    }

    private final Code code;
    private final boolean refundable;
    private final String upstreamStatus;

    public VoiceException(Code code, String message) {
        this(code, message, false, "");
    }

    VoiceException(Code code, String message, boolean refundable, String upstreamStatus) {
        super(message);
        this.code = code;
        this.refundable = refundable;
        this.upstreamStatus = upstreamStatus;
    }

    public Code code() {
        return code;
    }

    /**
     * True when ElevenLabs certainly charged nothing: the request was never sent, or it was refused with an error
     * status before any audio. The budget may then give back what it reserved. A timeout or an empty success is never
     * refundable, because the work may have been done and charged.
     */
    public boolean refundable() {
        return refundable;
    }

    /** The machine-readable status of an upstream refusal, such as {@code voice_not_found}; empty otherwise. */
    public String upstreamStatus() {
        return upstreamStatus;
    }
}
