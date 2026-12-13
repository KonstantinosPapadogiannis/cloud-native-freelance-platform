package dit.hua.gr.backend.voice;

import java.util.List;

/**
 * One sentence to speak. {@code previousRequestIds} are the upstream request IDs of the sentences before it in the
 * same answer, so the voice carries over; {@code purpose} ({@code answer}, {@code card} or {@code notice}) is only
 * logged. The controller checks every field, so a bad request gets {@code VOICE_BAD_REQUEST} and not a generic 400.
 */
public record SpeechRequest(String text, List<String> previousRequestIds, String purpose) {}
