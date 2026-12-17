package dit.hua.gr.backend.voice;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * What the browser needs to run voice mode, or only {@code {"enabled": false}}, in which case it shows no microphone.
 * It never holds the voice ID, the key or a model name.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record VoiceConfigResponse(boolean enabled, Stt stt, Tts tts, Limits limits) {

    public record Stt(
            String languageCode,
            int sampleRate,
            int maxUtteranceSeconds,
            String commitStrategy,
            double vadSilenceSeconds) {}

    public record Tts(String format, int sampleRate, int maxCharsPerRequest, int maxCharsPerAnswer) {}

    public record Limits(int dailyCharsLeft) {}

    static VoiceConfigResponse disabled() {
        return new VoiceConfigResponse(false, null, null, null);
    }
}
