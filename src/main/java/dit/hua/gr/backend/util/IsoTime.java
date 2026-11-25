package dit.hua.gr.backend.util;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

/** Formats stored local timestamps as ISO-8601 with an offset (UTC prints as Z). */
public final class IsoTime {

    private IsoTime() {
    }

    public static String format(LocalDateTime time) {
        return time.atZone(ZoneId.systemDefault()).toOffsetDateTime()
                .format(DateTimeFormatter.ISO_OFFSET_DATE_TIME);
    }
}
