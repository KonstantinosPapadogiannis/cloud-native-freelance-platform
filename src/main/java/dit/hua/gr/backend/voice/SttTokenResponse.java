package dit.hua.gr.backend.voice;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import java.util.List;

/**
 * A single-use token and everything the browser needs to open the realtime Scribe session itself: the WebSocket
 * {@code url} and the {@code query} to send with it, named as ElevenLabs names them.
 */
public record SttTokenResponse(String token, Instant expiresAt, String url, Query query) {

    public record Query(
            @JsonProperty("model_id") String modelId,
            @JsonProperty("language_code") String languageCode,
            @JsonProperty("audio_format") String audioFormat,
            @JsonProperty("commit_strategy") String commitStrategy,
            @JsonProperty("vad_silence_threshold_secs") double vadSilenceThresholdSecs,
            @JsonProperty("include_timestamps") boolean includeTimestamps,
            @JsonProperty("keyterms") List<String> keyterms) {}
}
