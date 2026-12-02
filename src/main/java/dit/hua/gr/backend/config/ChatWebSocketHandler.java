package dit.hua.gr.backend.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.AuthSessionService;
import dit.hua.gr.backend.service.ChatRealtime;
import dit.hua.gr.backend.service.ChatService;
import dit.hua.gr.backend.service.JwtService;
import dit.hua.gr.backend.service.UserDetailsServiceImp;
import dit.hua.gr.backend.service.UserService;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/**
 * Chat socket. A browser cannot set an Authorization header on a WebSocket, and a token in the URL ends up in
 * access logs, so the first frame must be {@code {"type":"auth","token":"..."}} within a few seconds.
 * Client frames: ping, typing {projectId, freelancer, typing}, read {projectId, freelancer}. Sending a message stays a REST call.
 * Frames above a per-socket rate are ignored, because each one costs database work.
 */
@Component
public class ChatWebSocketHandler extends TextWebSocketHandler implements DisposableBean {
    private static final Logger log = LoggerFactory.getLogger(ChatWebSocketHandler.class);
    private static final String USER_KEY = "chat.user";
    private static final String SESSION_KEY = "chat.session";
    private static final long AUTH_TIMEOUT_SECONDS = 5;
    private static final String BUDGET_KEY = "chat.budget.";
    private static final long BUDGET_WINDOW_NANOS = TimeUnit.SECONDS.toNanos(10);
    /** Frames per window for each type, well above what the client sends; other types are ignored. */
    private static final Map<String, Integer> FRAME_BUDGET = Map.of("ping", 5, "typing", 10, "read", 30);

    private final ObjectMapper mapper;
    private final JwtService jwtService;
    private final AuthSessionService authSessions;
    private final UserDetailsServiceImp userDetailsService;
    private final UserService userService;
    private final ChatRealtime realtime;
    private final ChatService chatService;
    private final ScheduledExecutorService timeouts = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "chat-ws-auth-timeout");
        t.setDaemon(true);
        return t;
    });

    public ChatWebSocketHandler(
            ObjectMapper mapper,
            JwtService jwtService,
            AuthSessionService authSessions,
            UserDetailsServiceImp userDetailsService,
            UserService userService,
            ChatRealtime realtime,
            ChatService chatService) {
        this.mapper = mapper;
        this.jwtService = jwtService;
        this.authSessions = authSessions;
        this.userDetailsService = userDetailsService;
        this.userService = userService;
        this.realtime = realtime;
        this.chatService = chatService;
    }

    @Override
    public void destroy() {
        timeouts.shutdownNow();
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        timeouts.schedule(
                () -> {
                    if (!session.getAttributes().containsKey(USER_KEY)) {
                        realtime.close(session, ChatRealtime.UNAUTHORIZED);
                    }
                },
                AUTH_TIMEOUT_SECONDS,
                TimeUnit.SECONDS);
    }

    @Override
    protected void handleTextMessage(WebSocketSession raw, TextMessage frame) throws IOException {
        JsonNode json;
        try {
            json = mapper.readTree(frame.getPayload());
        } catch (IOException e) {
            realtime.close(raw, CloseStatus.BAD_DATA);
            return;
        }
        String type = json.path("type").asText("");
        User user = (User) raw.getAttributes().get(USER_KEY);
        if (user == null) {
            if ("auth".equals(type)) {
                authenticate(raw, json.path("token").asText(""));
            } else {
                realtime.close(raw, ChatRealtime.UNAUTHORIZED);
            }
            return;
        }
        if (!withinBudget(raw, type)) {
            return;
        }
        WebSocketSession out = (WebSocketSession) raw.getAttributes().get(SESSION_KEY);
        if (!realtime.ensureAuthorized(out, user.getUsername())) {
            return;
        }
        switch (type) {
            case "ping" -> realtime.send(out, Map.of("type", "pong"));
            case "typing" ->
                realtime.typing(
                        json.path("projectId").asInt(),
                        freelancerOf(json),
                        user,
                        json.path("typing").asBoolean(false));
            case "read" ->
                chatService
                        .thread(json.path("projectId").asInt(), freelancerOf(json), user)
                        .filter(t -> t.readable() && t.freelancer() != null)
                        .ifPresent(thread -> {
                            ChatService.ReadResult result = chatService.markRead(thread, user);
                            if (result.updated() > 0) {
                                realtime.messagesRead(thread, user, result.readAt());
                            }
                        });
            default -> throw new IllegalStateException("Frame type without a handler: " + type);
        }
    }

    /** The conversation's freelancer; null means the default one, as on the REST endpoints. */
    private static String freelancerOf(JsonNode frame) {
        JsonNode freelancer = frame.path("freelancer");
        return freelancer.isTextual() ? freelancer.asText() : null;
    }

    /** Fixed-window count per socket and frame type. Frames of one socket arrive one at a time. */
    private static boolean withinBudget(WebSocketSession session, String type) {
        Integer limit = FRAME_BUDGET.get(type);
        if (limit == null) {
            log.debug("Ignoring chat frame of type '{}'", type);
            return false;
        }
        long now = System.nanoTime();
        Window window = (Window) session.getAttributes().get(BUDGET_KEY + type);
        if (window == null || now - window.start >= BUDGET_WINDOW_NANOS) {
            window = new Window(now);
            session.getAttributes().put(BUDGET_KEY + type, window);
        }
        return ++window.used <= limit;
    }

    private static final class Window {
        private final long start;
        private int used;

        private Window(long start) {
            this.start = start;
        }
    }

    private void authenticate(WebSocketSession raw, String token) {
        User user;
        Instant expiresAt;
        int tokenVersion;
        java.util.UUID sid;
        try {
            String username = jwtService.extractUsername(token);
            UserDetails details = userDetailsService.loadUserByUsername(username);
            user = userService.findUserByUsername(username).orElse(null);
            if (user == null || !jwtService.isValid(token, details) || !details.isEnabled()) {
                realtime.close(raw, ChatRealtime.UNAUTHORIZED);
                return;
            }
            // A token whose sign-in session was logged out or went idle opens no socket.
            sid = jwtService.extractSessionId(token).orElse(null);
            if (sid == null || authSessions.state(sid, user.getId()) != AuthSessionService.SessionState.ACTIVE) {
                realtime.close(raw, ChatRealtime.UNAUTHORIZED);
                return;
            }
            expiresAt = jwtService.extractClaim(token, Claims::getExpiration).toInstant();
            tokenVersion = jwtService.extractTokenVersion(token);
        } catch (JwtException | IllegalArgumentException | UsernameNotFoundException e) {
            realtime.close(raw, ChatRealtime.UNAUTHORIZED);
            return;
        } catch (RuntimeException e) {
            fail(raw, e);
            return;
        }
        try {
            raw.getAttributes().put(ChatRealtime.EXPIRES_KEY, expiresAt);
            raw.getAttributes().put(ChatRealtime.TOKEN_VERSION_KEY, tokenVersion);
            raw.getAttributes().put(ChatRealtime.AUTH_SESSION_KEY, sid);
            WebSocketSession out = realtime.register(user.getUsername(), raw, user);
            raw.getAttributes().put(USER_KEY, user);
            raw.getAttributes().put(SESSION_KEY, out);
            realtime.send(out, Map.of("type", "ready", "username", user.getUsername()));
        } catch (ChatRealtime.TooManySockets e) {
            realtime.close(raw, CloseStatus.POLICY_VIOLATION);
        } catch (RuntimeException e) {
            fail(raw, e);
        }
    }

    /** Our fault, not the token's: the client keeps its session and tries again. */
    private void fail(WebSocketSession session, RuntimeException e) {
        log.warn("Could not open a chat socket", e);
        realtime.close(session, CloseStatus.SERVER_ERROR);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        User user = (User) session.getAttributes().get(USER_KEY);
        if (user != null) {
            realtime.unregister(user.getUsername(), session.getId(), user);
        }
    }
}
