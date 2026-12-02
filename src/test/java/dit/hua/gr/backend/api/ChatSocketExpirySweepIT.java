package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/**
 * A socket that sends and receives nothing must still be closed when its token expires. Runs with a fast
 * heartbeat so the sweep happens within the test; {@link ChatSocketIT} covers the frame and event paths.
 */
@SpringBootTest(
        classes = BackendApplication.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "app.chat.heartbeat-ms=500")
@ActiveProfiles("test")
class ChatSocketExpirySweepIT {
    @LocalServerPort
    int port;

    @Autowired
    UserRepository users;

    @Autowired
    dit.hua.gr.backend.service.AuthSessionService sessions;

    @Autowired
    dit.hua.gr.backend.service.JwtService jwt;

    @Value("${jwt.secret}")
    String secret;

    @Test
    void idleSocketIsClosedOnceItsTokenExpires() throws Exception {
        User u = new User();
        u.setUsername("idle-sweep");
        u.setEmail("idle-sweep@example.test");
        u.setPassword("{noop}x");
        u.setRole(Role.CLIENT);
        u.setVerified(true);
        users.save(u);
        // A live sign-in session, so only the token expiry can end the socket.
        String sid = jwt.extractSessionId(sessions.start(u, dit.hua.gr.backend.model.SessionMethod.PASSWORD))
                .orElseThrow()
                .toString();
        String token = Jwts.builder()
                .subject(u.getUsername())
                .claim("sid", sid)
                .expiration(new Date(System.currentTimeMillis() + 2_000))
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)))
                .compact();
        BlockingQueue<String> inbox = new LinkedBlockingQueue<>();
        BlockingQueue<CloseStatus> closed = new LinkedBlockingQueue<>();
        WebSocketSession s = new StandardWebSocketClient()
                .execute(
                        new TextWebSocketHandler() {
                            @Override
                            protected void handleTextMessage(WebSocketSession session, TextMessage message) {
                                inbox.add(message.getPayload());
                            }

                            @Override
                            public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
                                closed.add(status);
                            }
                        },
                        "ws://localhost:" + port + "/api/ws/chat")
                .get(5, TimeUnit.SECONDS);
        s.sendMessage(new TextMessage("{\"type\":\"auth\",\"token\":\"" + token + "\"}"));
        assertThat(inbox.poll(5, TimeUnit.SECONDS)).contains("ready");

        // nothing more is sent: only the server's own sweep can notice the expiry
        CloseStatus status = closed.poll(6, TimeUnit.SECONDS);
        assertThat(status).as("close status").isNotNull();
        assertThat(status.getCode()).isEqualTo(4401);
    }
}
