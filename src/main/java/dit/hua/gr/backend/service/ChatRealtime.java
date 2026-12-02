package dit.hua.gr.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.dto.MessageDTO;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import java.io.IOException;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;

/**
 * Pushes chat events to connected users. This instance holds its own sockets; {@link ChatCluster} carries events
 * and presence between instances. The REST endpoints stay the source of truth and clients re-fetch after a
 * reconnect.
 */
@Component
public class ChatRealtime implements ChatCluster.Listener {
    private static final Logger log = LoggerFactory.getLogger(ChatRealtime.class);
    private static final int SEND_TIME_LIMIT_MS = 5_000;
    private static final int BUFFER_LIMIT_BYTES = 256 * 1024;
    /** Session attribute holding the {@link Instant} at which the socket's token expires. */
    public static final String EXPIRES_KEY = "chat.expiresAt";
    /** The account's token version when the socket authenticated; a password reset raises it. */
    public static final String TOKEN_VERSION_KEY = "chat.tokenVersion";
    /** The {@link UUID} of the sign-in session the socket's token belongs to; logout or inactivity ends it. */
    public static final String AUTH_SESSION_KEY = "chat.authSessionId";

    public static final CloseStatus UNAUTHORIZED = new CloseStatus(4401, "Unauthorized");
    /** Tabs and devices of one user on one instance; far above normal use. */
    public static final int MAX_SOCKETS_PER_USER = 10;

    public static class TooManySockets extends RuntimeException {
        public TooManySockets() {
            super("Too many chat sockets for one user");
        }
    }

    private final ObjectMapper mapper;
    private final ChatService chatService;
    private final UserRepository users;
    private final ChatCluster cluster;
    private final AuthSessionService authSessions;
    private final Map<String, Set<WebSocketSession>> sessionsByUser = new ConcurrentHashMap<>();
    /**
     * A user's sockets and their presence in the cluster change together, so both happen under the user's lock.
     * Striped, so a slow database call holds up few other users.
     */
    private final Object[] userLocks = Stream.generate(Object::new).limit(64).toArray();

    public ChatRealtime(
            ObjectMapper mapper,
            ChatService chatService,
            UserRepository users,
            ChatCluster cluster,
            AuthSessionService authSessions) {
        this.cluster = cluster;
        this.authSessions = authSessions;
        this.users = users;
        this.mapper = mapper;
        this.chatService = chatService;
        cluster.subscribe(this);
    }

    /** Registers an authenticated socket. Returns the decorated session to use for sending. */
    public WebSocketSession register(String username, WebSocketSession raw, User user) {
        WebSocketSession session = new ConcurrentWebSocketSessionDecorator(raw, SEND_TIME_LIMIT_MS, BUFFER_LIMIT_BYTES);
        Set<String> counterparts = chatService.counterpartUsernames(user);
        for (String other : cluster.onlineAmong(counterparts)) {
            send(session, Map.of("type", "presence", "username", other, "online", true));
        }
        boolean cameOnline;
        synchronized (lockFor(username)) {
            Set<WebSocketSession> sessions = sessionsByUser.computeIfAbsent(username, k -> new CopyOnWriteArraySet<>());
            if (sessions.size() >= MAX_SOCKETS_PER_USER) {
                throw new TooManySockets();
            }
            boolean first = sessions.isEmpty();
            sessions.add(session);
            try {
                cameOnline = first && cluster.join(username);
            } catch (RuntimeException e) {
                discard(username, session.getId());
                throw e;
            }
        }
        if (cameOnline) {
            announcePresence(counterparts, username, true);
        }
        return session;
    }

    public void unregister(String username, String sessionId, User user) {
        boolean wentOffline;
        synchronized (lockFor(username)) {
            wentOffline = discard(username, sessionId) && cluster.leave(username);
        }
        if (wentOffline && user != null) {
            announcePresence(chatService.counterpartUsernames(user), username, false);
        }
    }

    /** Forgets the socket; true when it was the user's last one here. Call under the user's lock. */
    private boolean discard(String username, String sessionId) {
        Set<WebSocketSession> sessions = sessionsByUser.get(username);
        if (sessions == null) {
            return false;
        }
        sessions.removeIf(s -> s.getId().equals(sessionId));
        return sessions.isEmpty() && sessionsByUser.remove(username, sessions);
    }

    private Object lockFor(String username) {
        return userLocks[Math.floorMod(username.hashCode(), userLocks.length)];
    }

    @Scheduled(fixedDelayString = "${app.chat.heartbeat-ms:20000}")
    public void heartbeat() {
        closeExpiredSessions();
        for (String username : cluster.heartbeat(Set.copyOf(sessionsByUser.keySet()))) {
            users.findByUsername(username)
                    .ifPresent(user -> announcePresence(chatService.counterpartUsernames(user), username, false));
        }
    }

    /** An idle socket sends and receives nothing, so nothing else would notice that its token has expired. */
    private void closeExpiredSessions() {
        closeEndedSignIns(
                sessionsByUser.values().stream().flatMap(Collection::stream).toList());
        sessionsByUser.forEach((username, sessions) -> {
            List<WebSocketSession> open = List.copyOf(sessions);
            open.stream().filter(ChatRealtime::isExpired).forEach(s -> close(s, UNAUTHORIZED));
            // One lookup per user: a password reset ends their sessions, including sockets that sit idle.
            open.stream().filter(s -> !isExpired(s)).findFirst().ifPresent(any -> {
                int current = users.findByUsername(username)
                        .map(User::getTokenVersion)
                        .orElse(-1);
                open.stream().filter(s -> !isCurrentVersion(s, current)).forEach(s -> close(s, UNAUTHORIZED));
            });
        });
    }

    private void announcePresence(Set<String> to, String username, boolean online) {
        to.forEach(other -> publish(other, Map.of("type", "presence", "username", username, "online", online)));
    }

    /** A new message goes to both participants (the sender's other tabs included). */
    public void messageSent(ChatThread thread, User sender, MessageDTO message, boolean first) {
        User recipient = thread.counterpart(sender);
        if (first) {
            // A conversation that did not exist when the sockets opened: neither side knows the other is online.
            for (String online : cluster.onlineAmong(Set.of(sender.getUsername(), recipient.getUsername()))) {
                String to = online.equals(sender.getUsername()) ? recipient.getUsername() : sender.getUsername();
                announcePresence(Set.of(to), online, true);
            }
        }
        Map<String, Object> event = event("message", thread);
        cluster.send(new ChatCluster.Envelope(sender.getUsername(), event, message.getId()));
        cluster.send(new ChatCluster.Envelope(recipient.getUsername(), event, message.getId()));
        Map<String, Object> unread = event("unread", thread);
        unread.put("count", chatService.unreadCount(thread, recipient));
        publish(recipient.getUsername(), unread);
    }

    /** The reader opened the thread: the author sees the ticks turn, the reader's other tabs clear the badge. */
    public void messagesRead(ChatThread thread, User reader, String readAt) {
        Map<String, Object> read = event("read", thread);
        read.put("reader", reader.getUsername());
        read.put("readAt", readAt);
        publish(thread.counterpart(reader).getUsername(), read);
        Map<String, Object> unread = event("unread", thread);
        unread.put("count", 0);
        publish(reader.getUsername(), unread);
    }

    /** Relayed only inside a conversation that is open for sending. */
    public void typing(Integer projectId, String freelancer, User user, boolean typing) {
        chatService
                .thread(projectId, freelancer, user)
                .filter(ChatThread::canSend)
                .ifPresent(thread -> {
                    Map<String, Object> event = event("typing", thread);
                    event.put("username", user.getUsername());
                    event.put("typing", typing);
                    publish(thread.counterpart(user).getUsername(), event);
                });
    }

    private static Map<String, Object> event(String type, ChatThread thread) {
        Map<String, Object> event = new HashMap<>();
        event.put("type", type);
        event.put("projectId", thread.project().getId());
        event.put("freelancer", thread.freelancer().getUsername());
        return event;
    }

    /** Delivers to every socket of the user, on whichever instance it is. */
    public void publish(String username, Map<String, Object> event) {
        cluster.send(new ChatCluster.Envelope(username, event, null));
    }

    @Override
    public void onEvent(ChatCluster.Envelope envelope) {
        String username = envelope.to();
        Collection<WebSocketSession> sessions = sessionsByUser.getOrDefault(username, Set.of());
        if (sessions.isEmpty()) {
            return;
        }
        Map<String, Object> event = envelope.event();
        if (envelope.messageId() != null) {
            Optional<MessageDTO> message = chatService.message(envelope.messageId());
            if (message.isEmpty()) {
                return;
            }
            event = new HashMap<>(event);
            event.put("message", message.get());
        }
        List<WebSocketSession> targets = closeEndedSignIns(sessions);
        boolean enabled = isEnabled(username);
        Map<String, Object> payload = event;
        targets.forEach(s -> {
            if (enabled && !isExpired(s)) {
                send(s, payload);
            } else {
                close(s, UNAUTHORIZED);
            }
        });
    }

    @Override
    public void onGap() {
        sessionsByUser
                .values()
                .forEach(sessions -> List.copyOf(sessions).forEach(s -> close(s, CloseStatus.SERVICE_RESTARTED)));
    }

    /**
     * A socket outlives the request that authenticated it, so the token expiry and the account state are checked
     * again while it is open. Closes the socket and returns false once either no longer holds.
     */
    public boolean ensureAuthorized(WebSocketSession session, String username) {
        if (!isExpired(session)) {
            User account = users.findByUsername(username).orElse(null);
            if (account != null
                    && account.isEnabled()
                    && isCurrentVersion(session, account.getTokenVersion())
                    && authSessionId(session)
                            .map(sid ->
                                    authSessions.state(sid, account.getId()) == AuthSessionService.SessionState.ACTIVE)
                            .orElse(false)) {
                return true;
            }
        }
        close(session, UNAUTHORIZED);
        return false;
    }

    /**
     * Closes the sockets whose sign-in session has ended (logout, inactivity, lifetime) with one database query,
     * and returns the ones still open.
     */
    private List<WebSocketSession> closeEndedSignIns(Collection<WebSocketSession> sockets) {
        List<WebSocketSession> open = List.copyOf(sockets);
        if (open.isEmpty()) {
            return open;
        }
        Set<UUID> active = authSessions.active(
                open.stream().flatMap(s -> authSessionId(s).stream()).toList());
        List<WebSocketSession> live = new java.util.ArrayList<>();
        for (WebSocketSession s : open) {
            if (authSessionId(s).filter(active::contains).isPresent()) {
                live.add(s);
            } else {
                close(s, UNAUTHORIZED);
            }
        }
        return live;
    }

    private static Optional<UUID> authSessionId(WebSocketSession session) {
        return session.getAttributes().get(AUTH_SESSION_KEY) instanceof UUID sid ? Optional.of(sid) : Optional.empty();
    }

    private boolean isEnabled(String username) {
        return users.findByUsername(username).map(User::isEnabled).orElse(false);
    }

    private static boolean isCurrentVersion(WebSocketSession session, int current) {
        Object opened = session.getAttributes().get(TOKEN_VERSION_KEY);
        return opened instanceof Integer version && version == current;
    }

    private static boolean isExpired(WebSocketSession session) {
        Instant expiresAt = (Instant) session.getAttributes().get(EXPIRES_KEY);
        return expiresAt == null || !Instant.now().isBefore(expiresAt);
    }

    public void close(WebSocketSession session, CloseStatus status) {
        try {
            session.close(status);
        } catch (IOException ignored) {
            // Already gone.
        }
    }

    public void send(WebSocketSession session, Object event) {
        try {
            if (session.isOpen()) {
                session.sendMessage(new TextMessage(mapper.writeValueAsString(event)));
            }
        } catch (JsonProcessingException e) {
            log.warn("Could not serialise chat event", e);
        } catch (Exception e) {
            log.debug("Dropping chat event for {}: {}", session.getId(), e.getMessage());
        }
    }
}
