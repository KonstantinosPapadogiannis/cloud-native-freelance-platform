package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.service.AuthSessionService;
import dit.hua.gr.backend.service.JwtService;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Date;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/** Real sockets against a random port: auth frame, live messages, typing, read receipts, presence. */
@SpringBootTest(classes = BackendApplication.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@AutoConfigureTestRestTemplate
class ChatSocketIT {
    private static final AtomicInteger SEQ = new AtomicInteger();

    @LocalServerPort
    int port;

    @Autowired
    UserRepository users;

    @Autowired
    ProjectRepository projects;

    @Autowired
    ChatMessageRepository messages;

    @Autowired
    ApplicationRepository applications;

    @Autowired
    JwtService jwt;

    @Autowired
    AuthSessionService sessions;

    @Autowired
    dit.hua.gr.backend.service.ChatRealtime realtime;

    @Autowired
    ObjectMapper mapper;

    @Autowired
    TestRestTemplate rest;

    @Value("${jwt.secret}")
    String secret;

    private User user(String name, Role role) {
        String unique = name + "-ws" + SEQ.incrementAndGet();
        User u = new User();
        u.setUsername(unique);
        u.setEmail(unique + "@example.test");
        u.setPassword("{noop}x");
        u.setRole(role);
        u.setVerified(true);
        return users.save(u);
    }

    private record Client(WebSocketSession session, BlockingQueue<JsonNode> inbox, BlockingQueue<CloseStatus> closed) {
        void expectUnauthorizedClose() throws Exception {
            CloseStatus status = closed.poll(5, TimeUnit.SECONDS);
            assertThat(status).as("close status").isNotNull();
            assertThat(status.getCode()).isEqualTo(4401);
        }

        void send(String json) throws Exception {
            session.sendMessage(new TextMessage(json));
        }

        JsonNode next(String type) throws Exception {
            while (true) {
                JsonNode n = inbox.poll(5, TimeUnit.SECONDS);
                assertThat(n).as("event of type " + type).isNotNull();
                if (type.equals(n.path("type").asText())) {
                    return n;
                }
            }
        }
    }

    private Client connect(User u) throws Exception {
        return connect(sessions.start(u, SessionMethod.PASSWORD));
    }

    private Client connect(String token) throws Exception {
        BlockingQueue<JsonNode> inbox = new LinkedBlockingQueue<>();
        BlockingQueue<CloseStatus> closed = new LinkedBlockingQueue<>();
        WebSocketSession s = new StandardWebSocketClient()
                .execute(
                        new TextWebSocketHandler() {
                            @Override
                            protected void handleTextMessage(WebSocketSession session, TextMessage message)
                                    throws Exception {
                                inbox.add(mapper.readTree(message.getPayload()));
                            }

                            @Override
                            public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
                                closed.add(status);
                            }
                        },
                        "ws://localhost:" + port + "/api/ws/chat")
                .get(5, TimeUnit.SECONDS);
        Client c = new Client(s, inbox, closed);
        c.send("{\"type\":\"auth\",\"token\":\"" + token + "\"}");
        c.next("ready");
        return c;
    }

    /** Signed like a real token of a live sign-in session, but expiring within a few seconds. */
    private String shortLivedToken(User u) {
        String sid = jwt.extractSessionId(sessions.start(u, SessionMethod.PASSWORD))
                .orElseThrow()
                .toString();
        return Jwts.builder()
                .subject(u.getUsername())
                .claim("sid", sid)
                .expiration(new Date(System.currentTimeMillis() + 3_000))
                .signWith(Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8)))
                .compact();
    }

    private Project project(User client, User freelancer) {
        Project p = new Project();
        p.setTitle("T");
        p.setDescription("D");
        p.setBudget(10.0);
        p.setDeadline(LocalDate.now().plusDays(5));
        p.setClient(client);
        p.setFreelancer(freelancer);
        p.setProjectStatus(ProjectStatus.IN_PROGRESS);
        return projects.save(p);
    }

    private void sendMessage(User sender, Project p) {
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(sessions.start(sender, SessionMethod.PASSWORD));
        h.setContentType(MediaType.APPLICATION_JSON);
        rest.postForEntity(
                "/api/chat/" + p.getId() + "/send", new HttpEntity<>("{\"content\":\"hi\"}", h), String.class);
    }

    private User candidate(Project p, String name) {
        User u = user(name, Role.FREELANCER);
        Application a = new Application();
        a.setProject(p);
        a.setFreelancer(u);
        a.setCover_letter("Hello");
        a.setCreated_at(LocalDateTime.now());
        a.setApplicationStatus(ApplicationStatus.WAITING);
        applications.save(a);
        return u;
    }

    private void sendTo(User sender, Project p, User candidate) {
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(sessions.start(sender, SessionMethod.PASSWORD));
        h.setContentType(MediaType.APPLICATION_JSON);
        assertThat(rest.postForEntity(
                                "/api/chat/" + p.getId() + "/send?freelancer=" + candidate.getUsername(),
                                new HttpEntity<>("{\"content\":\"hi\"}", h),
                                String.class)
                        .getStatusCode()
                        .value())
                .isEqualTo(200);
    }

    private static String frame(String type, Project p, User candidate) {
        return "{\"type\":\"" + type + "\",\"typing\":true,\"projectId\":" + p.getId() + ",\"freelancer\":\""
                + candidate.getUsername() + "\"}";
    }

    @Test
    void candidateConversationsAreIsolatedFromEachOther() throws Exception {
        User client = user("client", Role.CLIENT);
        Project p = project(client, null);
        p.setProjectStatus(ProjectStatus.APPROVED);
        projects.save(p);
        User first = candidate(p, "first");
        User second = candidate(p, "second");
        Client c = connect(client);
        Client a = connect(first);
        Client b = connect(second);

        // The first message of a thread announces both sides without a reconnect.
        sendTo(client, p, first);
        assertThat(a.next("presence").path("username").asText()).isEqualTo(client.getUsername());
        assertThat(c.next("presence").path("username").asText()).isEqualTo(first.getUsername());
        assertThat(a.next("message").path("freelancer").asText()).isEqualTo(first.getUsername());
        sendTo(client, p, second);
        assertThat(b.next("message").path("freelancer").asText()).isEqualTo(second.getUsername());

        c.send(frame("typing", p, first));
        assertThat(a.next("typing").path("freelancer").asText()).isEqualTo(first.getUsername());

        // Another candidate naming that thread reaches nobody and changes nothing.
        b.send(frame("typing", p, first));
        b.send(frame("read", p, first));
        b.send("{\"type\":\"ping\"}");
        b.next("pong");
        assertThat(messages.findAll())
                .filteredOn(m -> m.getProject().getId().equals(p.getId()))
                .hasSize(2)
                .allSatisfy(m -> assertThat(m.getReadAt()).isNull());

        a.send(frame("read", p, first));
        JsonNode read = c.next("read");
        assertThat(read.path("reader").asText()).isEqualTo(first.getUsername());
        assertThat(read.path("freelancer").asText()).isEqualTo(first.getUsername());
        a.send(frame("typing", p, first));
        assertThat(c.next("typing").path("username").asText()).isEqualTo(first.getUsername());

        // Nothing of the first conversation ever reached the second candidate.
        assertThat(b.inbox())
                .noneMatch(n -> first.getUsername().equals(n.path("freelancer").asText())
                        || first.getUsername().equals(n.path("username").asText()));
    }

    @Test
    void logoutClosesTheSocket() throws Exception {
        User u = user("leaving", Role.CLIENT);
        String token = sessions.start(u, SessionMethod.PASSWORD);
        Client c = connect(token);
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(token);

        assertThat(rest.postForEntity("/api/logout", new HttpEntity<>(h), Void.class)
                        .getStatusCode()
                        .value())
                .isEqualTo(204);
        realtime.heartbeat();

        c.expectUnauthorizedClose();
    }

    @Test
    void expiredTokenClosesTheSocketOnTheNextFrame() throws Exception {
        Client c = connect(shortLivedToken(user("expiring", Role.CLIENT)));
        Thread.sleep(3_500);
        c.send("{\"type\":\"ping\"}");
        c.expectUnauthorizedClose();
        assertThat(c.inbox()).noneMatch(n -> "pong".equals(n.path("type").asText()));
    }

    @Test
    void expiredTokenReceivesNoFurtherEvents() throws Exception {
        User client = user("client", Role.CLIENT);
        User freelancer = user("freelancer", Role.FREELANCER);
        Project p = project(client, freelancer);
        Client f = connect(shortLivedToken(freelancer));
        Thread.sleep(3_500);
        sendMessage(client, p);
        f.expectUnauthorizedClose();
        assertThat(f.inbox()).noneMatch(n -> "message".equals(n.path("type").asText()));
    }

    @Test
    void disabledAccountLosesItsSocket() throws Exception {
        User u = user("disabled", Role.CLIENT);
        Client c = connect(u);
        u.setVerified(false);
        users.save(u);
        c.send("{\"type\":\"ping\"}");
        c.expectUnauthorizedClose();
    }

    @Test
    void liveMessageTypingReadAndPresence() throws Exception {
        User client = user("client", Role.CLIENT);
        User freelancer = user("freelancer", Role.FREELANCER);
        Project p = project(client, freelancer);

        Client c = connect(client);
        Client f = connect(freelancer);
        assertThat(c.next("presence").path("username").asText()).isEqualTo(freelancer.getUsername());

        f.send("{\"type\":\"typing\",\"projectId\":" + p.getId() + ",\"typing\":true}");
        JsonNode typing = c.next("typing");
        assertThat(typing.path("username").asText()).isEqualTo(freelancer.getUsername());
        assertThat(typing.path("typing").asBoolean()).isTrue();

        sendMessage(client, p);
        assertThat(f.next("message").path("message").path("content").asText()).isEqualTo("hi");
        assertThat(f.next("unread").path("count").asInt()).isEqualTo(1);

        f.send("{\"type\":\"read\",\"projectId\":" + p.getId() + "}");
        assertThat(c.next("read").path("reader").asText()).isEqualTo(freelancer.getUsername());

        f.session().close(CloseStatus.NORMAL);
        JsonNode offline = c.next("presence");
        assertThat(offline.path("online").asBoolean()).isFalse();
        c.session().close();
    }

    /** The freelancer side of a project is loaded lazily, so the client's frames need it resolved. */
    @Test
    void theClientsTypingAndReadReachTheFreelancer() throws Exception {
        User client = user("client", Role.CLIENT);
        User freelancer = user("freelancer", Role.FREELANCER);
        Project p = project(client, freelancer);
        sendMessage(freelancer, p);
        Client c = connect(client);
        Client f = connect(freelancer);

        c.send("{\"type\":\"typing\",\"projectId\":" + p.getId() + ",\"typing\":true}");
        assertThat(f.next("typing").path("username").asText()).isEqualTo(client.getUsername());

        c.send("{\"type\":\"read\",\"projectId\":" + p.getId() + "}");
        assertThat(f.next("read").path("reader").asText()).isEqualTo(client.getUsername());
        assertThat(c.session().isOpen()).isTrue();
    }

    @Test
    void framesFromANonParticipantReachNobodyAndChangeNothing() throws Exception {
        User client = user("client", Role.CLIENT);
        User freelancer = user("freelancer", Role.FREELANCER);
        Project p = project(client, freelancer);
        sendMessage(client, p);
        Client c = connect(client);
        Client f = connect(freelancer);
        Client outsider = connect(user("outsider", Role.FREELANCER));

        outsider.send("{\"type\":\"typing\",\"projectId\":" + p.getId() + ",\"typing\":true}");
        outsider.send("{\"type\":\"read\",\"projectId\":" + p.getId() + "}");
        // Frames of one socket are handled in order, so the pong means both are done.
        outsider.send("{\"type\":\"ping\"}");
        outsider.next("pong");

        assertThat(messages.findAll())
                .filteredOn(m -> m.getProject().getId().equals(p.getId()))
                .singleElement()
                .satisfies(m -> assertThat(m.getReadAt()).isNull());
        // The first typing event the client sees is the participant's, and no read receipt precedes it.
        f.send("{\"type\":\"typing\",\"projectId\":" + p.getId() + ",\"typing\":true}");
        JsonNode first = c.inbox().poll(5, TimeUnit.SECONDS);
        while (first != null && "presence".equals(first.path("type").asText())) {
            first = c.inbox().poll(5, TimeUnit.SECONDS);
        }
        assertThat(first).isNotNull();
        assertThat(first.path("type").asText()).isEqualTo("typing");
        assertThat(first.path("username").asText()).isEqualTo(freelancer.getUsername());
    }

    /** Opens the socket as a browser would through a proxy that keeps its Host and reports the scheme. */
    private WebSocketSession handshakeBehindProxy(String forwardedProto, String origin) throws Exception {
        WebSocketHttpHeaders headers = new WebSocketHttpHeaders();
        headers.setOrigin(origin);
        headers.add("X-Forwarded-Proto", forwardedProto);
        headers.add("X-Forwarded-For", "203.0.113.7");
        return new StandardWebSocketClient()
                .execute(new TextWebSocketHandler(), headers, URI.create("ws://localhost:" + port + "/api/ws/chat"))
                .get(5, TimeUnit.SECONDS);
    }

    /** The compose setup: plain HTTP, published on a port that is not 80. */
    @Test
    void httpPageOnACustomPortBehindAProxyCountsAsSameOrigin() throws Exception {
        try (WebSocketSession session = handshakeBehindProxy("http", "http://localhost:" + port)) {
            assertThat(session.isOpen()).isTrue();
        }
    }

    @Test
    void httpsPageBehindAProxyCountsAsSameOrigin() throws Exception {
        try (WebSocketSession session = handshakeBehindProxy("https", "https://localhost:" + port)) {
            assertThat(session.isOpen()).isTrue();
        }
    }

    @Test
    void foreignOriginIsRefused() {
        for (String origin : new String[] {"https://attacker.example", "http://localhost:1", "null"}) {
            assertThatThrownBy(() -> handshakeBehindProxy("https", origin)).hasMessageContaining("403");
        }
    }

    @Test
    void badTokenIsRejected() throws Exception {
        BlockingQueue<CloseStatus> closed = new LinkedBlockingQueue<>();
        WebSocketSession s = new StandardWebSocketClient()
                .execute(
                        new TextWebSocketHandler() {
                            @Override
                            public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
                                closed.add(status);
                            }
                        },
                        "ws://localhost:" + port + "/api/ws/chat")
                .get(5, TimeUnit.SECONDS);
        s.sendMessage(new TextMessage("{\"type\":\"auth\",\"token\":\"nope\"}"));
        CloseStatus status = closed.poll(5, TimeUnit.SECONDS);
        assertThat(status).isNotNull();
        assertThat(status.getCode()).isEqualTo(4401);
    }
}
