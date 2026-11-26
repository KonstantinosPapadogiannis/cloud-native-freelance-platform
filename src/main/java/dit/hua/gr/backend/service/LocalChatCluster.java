package dit.hua.gr.backend.service;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/** A single backend instance: events are delivered in the calling thread and presence is kept in memory. */
@Component
@ConditionalOnProperty(name = "app.chat.cluster", havingValue = "local")
public class LocalChatCluster implements ChatCluster {
    private final Set<String> online = ConcurrentHashMap.newKeySet();
    private volatile Listener listener;

    @Override
    public void subscribe(Listener listener) {
        this.listener = listener;
    }

    @Override
    public void send(Envelope envelope) {
        listener.onEvent(envelope);
    }

    @Override
    public boolean join(String username) {
        online.add(username);
        return true;
    }

    @Override
    public boolean leave(String username) {
        online.remove(username);
        return true;
    }

    @Override
    public Set<String> onlineAmong(Collection<String> usernames) {
        return usernames.stream().filter(online::contains).collect(Collectors.toSet());
    }

    @Override
    public Set<String> heartbeat(Set<String> localUsers) {
        return Set.of();
    }
}
