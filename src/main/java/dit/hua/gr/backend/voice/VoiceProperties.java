package dit.hua.gr.backend.voice;

import java.net.URI;
import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Voice mode of the assistant. Off unless {@code enabled}, and then only for the usernames in {@code allowedUsers}.
 * The key and the voice ID live only here: they never reach a response, the bundle or a log.
 *
 * <p>The budget refuses anything that would take the account below {@code minReserveCredits}. It counts speech as
 * characters times {@code ttsCreditMultiplier}, and an STT token as a whole session at {@code sttCreditsPerMinute},
 * against the last balance read, which it keeps for {@code balanceCacheTtl}. ElevenLabs shows a charge in the balance
 * late, so a charge keeps being subtracted from reads taken up to {@code balanceSettleWindow} after it. With
 * {@code dryRun} the speech endpoint answers with silence and never calls ElevenLabs.
 */
@ConfigurationProperties("app.voice")
public record VoiceProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue List<String> allowedUsers,
        @DefaultValue("") String apiKey,
        @DefaultValue("") String voiceId,
        @DefaultValue("https://api.elevenlabs.io") URI baseUrl,
        @DefaultValue("false") boolean dryRun,
        @DefaultValue("10000") long minReserveCredits,
        @DefaultValue("1.0") double ttsCreditMultiplier,
        @DefaultValue("24") int sttCreditsPerMinute,
        @DefaultValue("PT5M") Duration balanceCacheTtl,
        @DefaultValue("PT15M") Duration balanceSettleWindow,
        @DefaultValue Limits limits,
        @DefaultValue Tts tts,
        @DefaultValue Stt stt) {

    /** Characters per request and per answer, characters and STT tokens per day, requests per minute per user. */
    public record Limits(
            @DefaultValue("400") int maxCharsPerRequest,
            @DefaultValue("1200") int maxCharsPerAnswer,
            @DefaultValue("2000") int dailyCharsPerUser,
            @DefaultValue("6000") int dailyCharsTotal,
            @DefaultValue("6") int sttTokensPerMinute,
            @DefaultValue("30") int ttsRequestsPerMinute,
            @DefaultValue("100") int dailySttTokensPerUser,
            @DefaultValue("90") int sttSessionSeconds) {}

    /**
     * Text to speech. The defaults are the settings chosen by blind listening. {@code previousRequests} is how many
     * earlier sentences of the same answer are sent as {@code previous_request_ids}, so the voice carries over.
     */
    public record Tts(
            @DefaultValue("eleven_v4_turbo") String model,
            @DefaultValue("el") String languageCode,
            @DefaultValue("auto") String textNormalization,
            @DefaultValue("0.5") double stability,
            @DefaultValue("0.75") double similarity,
            @DefaultValue("0") double style,
            @DefaultValue("1.0") double speed,
            @DefaultValue("true") boolean speakerBoost,
            @DefaultValue("3") int previousRequests) {}

    /** Speech to text, which the browser streams straight to ElevenLabs with a single-use token. */
    public record Stt(@DefaultValue("scribe_v2_realtime") String model) {}

    /** Usernames match exactly; an empty list lets nobody in. */
    public boolean allows(String username) {
        if (username == null || username.isBlank()) {
            return false;
        }
        return allowedUsers.stream().map(String::trim).anyMatch(username::equals);
    }

    /** Without both, voice stays off for everyone and the app runs on text alone. */
    public boolean hasCredentials() {
        return !apiKey.isBlank() && !voiceId.isBlank();
    }

    /** The key and the voice ID stay out of logs. */
    @Override
    public String toString() {
        return "VoiceProperties[enabled=" + enabled + ", allowedUsers=" + allowedUsers.size() + ", credentials="
                + hasCredentials() + ", dryRun=" + dryRun + ", minReserveCredits=" + minReserveCredits
                + ", ttsCreditMultiplier=" + ttsCreditMultiplier + ", limits=" + limits + ", tts=" + tts + ", stt="
                + stt + "]";
    }
}
