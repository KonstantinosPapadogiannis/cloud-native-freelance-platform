package dit.hua.gr.backend.service;

import java.util.Collection;
import java.util.Map;
import java.util.Set;

/**
 * What the chat needs to share between backend instances: event delivery and who is online. A socket lives in one
 * instance only, so every event is offered to all of them.
 */
public interface ChatCluster {

    /**
     * An event for one user. When {@code messageId} is set, the delivering instance loads that chat message itself,
     * which keeps events small whatever the message length.
     */
    record Envelope(String to, Map<String, Object> event, Long messageId) {
    }

    interface Listener {
        void onEvent(Envelope envelope);

        /** Events may have been lost; clients have to fetch the current state again. */
        void onGap();
    }

    void subscribe(Listener listener);

    /** Offers the event to every instance, this one included. */
    void send(Envelope envelope);

    /** The user connected to this instance. True when no other instance had them. */
    boolean join(String username);

    /** The user's last socket on this instance closed. True when no instance has them any more. */
    boolean leave(String username);

    Set<String> onlineAmong(Collection<String> usernames);

    /**
     * Keeps this instance's users alive.
     *
     * @return users who went offline because the instance holding them stopped reporting
     */
    Set<String> heartbeat(Set<String> localUsers);
}
