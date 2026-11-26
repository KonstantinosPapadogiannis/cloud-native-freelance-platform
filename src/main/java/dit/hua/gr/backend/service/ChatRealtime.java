package dit.hua.gr.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.dto.MessageDTO;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;

import java.io.IOException;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;

/**
 * Pushes chat events to connected users. State is in memory, so it serves one backend instance;
 * the REST endpoints stay the source of truth and clients re-fetch after a reconnect.
 */
@Component
public class ChatRealtime {
    private static final Logger log = LoggerFactory.getLogger(ChatRealtime.class);
    private static final int SEND_TIME_LIMIT_MS = 5_000;
    private static final int BUFFER_LIMIT_BYTES = 256 * 1024;
    /** Session attribute holding the {@link Instant} at which the socket's token expires. */
    public static final String EXPIRES_KEY = "chat.expiresAt";
    public static final CloseStatus UNAUTHORIZED = new CloseStatus(4401, "Unauthorized");

    private final ObjectMapper mapper;
    private final ChatService chatService;
    private final UserRepository users;
    private final Map<String, Set<WebSocketSession>> sessionsByUser = new ConcurrentHashMap<>();

    public ChatRealtime(ObjectMapper mapper, ChatService chatService, UserRepository users) {
        this.users = users;
        this.mapper = mapper;
        this.chatService = chatService;
    }

    /** Registers an authenticated socket. Returns the decorated session to use for sending. */
    public WebSocketSession register(String username, WebSocketSession raw, User user) {
        WebSocketSession session = new ConcurrentWebSocketSessionDecorator(raw, SEND_TIME_LIMIT_MS, BUFFER_LIMIT_BYTES);
        Set<WebSocketSession> sessions = sessionsByUser.computeIfAbsent(username, k -> new CopyOnWriteArraySet<>());
        boolean first = sessions.isEmpty();
        sessions.add(session);
        Set<String> counterparts = chatService.counterpartUsernames(user);
        for (String other : counterparts) {
            if (isOnline(other)) {
                send(session, Map.of("type", "presence", "username", other, "online", true));
            }
        }
        if (first) {
            counterparts.forEach(other -> publish(other, Map.of("type", "presence", "username", username, "online", true)));
        }
        return session;
    }

    public void unregister(String username, String sessionId, User user) {
        Set<WebSocketSession> sessions = sessionsByUser.get(username);
        if (sessions == null) {
            return;
        }
        sessions.removeIf(s -> s.getId().equals(sessionId));
        if (sessions.isEmpty()) {
            sessionsByUser.remove(username, sessions);
            if (user != null) {
                chatService.counterpartUsernames(user).forEach(other ->
                        publish(other, Map.of("type", "presence", "username", username, "online", false)));
            }
        }
    }

    public boolean isOnline(String username) {
        Set<WebSocketSession> sessions = sessionsByUser.get(username);
        return sessions != null && !sessions.isEmpty();
    }

    /** A new message goes to both participants (the sender's other tabs included). */
    public void messageSent(Integer projectId, User sender, User recipient, MessageDTO message) {
        Map<String, Object> event = Map.of("type", "message", "projectId", projectId, "message", message);
        publish(sender.getUsername(), event);
        publish(recipient.getUsername(), event);
        publish(recipient.getUsername(), Map.of("type", "unread", "projectId", projectId,
                "count", chatService.unreadCount(projectId, recipient)));
    }

    /** The reader opened the thread: the author sees the ticks turn, the reader's other tabs clear the badge. */
    public void messagesRead(Integer projectId, User reader, String readAt) {
        chatService.counterpartOf(projectId, reader).ifPresent(author ->
                publish(author.getUsername(), Map.of("type", "read", "projectId", projectId,
                        "reader", reader.getUsername(), "readAt", readAt)));
        publish(reader.getUsername(), Map.of("type", "unread", "projectId", projectId, "count", 0));
    }

    public void typing(Integer projectId, User user, boolean typing) {
        chatService.counterpartOf(projectId, user).ifPresent(other ->
                publish(other.getUsername(), Map.of("type", "typing", "projectId", projectId,
                        "username", user.getUsername(), "typing", typing)));
    }

    public void publish(String username, Object event) {
        Collection<WebSocketSession> sessions = sessionsByUser.getOrDefault(username, Set.of());
        if (sessions.isEmpty()) {
            return;
        }
        List<WebSocketSession> targets = List.copyOf(sessions);
        boolean enabled = isEnabled(username);
        targets.forEach(s -> {
            if (enabled && !isExpired(s)) {
                send(s, event);
            } else {
                close(s, UNAUTHORIZED);
            }
        });
    }

    /**
     * A socket outlives the request that authenticated it, so the token expiry and the account state are checked
     * again while it is open. Closes the socket and returns false once either no longer holds.
     */
    public boolean ensureAuthorized(WebSocketSession session, String username) {
        if (!isExpired(session) && isEnabled(username)) {
            return true;
        }
        close(session, UNAUTHORIZED);
        return false;
    }

    private boolean isEnabled(String username) {
        return users.findByUsername(username).map(User::isEnabled).orElse(false);
    }

    private static boolean isExpired(WebSocketSession session) {
        Instant expiresAt = (Instant) session.getAttributes().get(EXPIRES_KEY);
        return expiresAt == null || !Instant.now().isBefore(expiresAt);
    }

    public void close(WebSocketSession session, CloseStatus status) {
        try {
            session.close(status);
        } catch (IOException ignored) {
            // already gone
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
