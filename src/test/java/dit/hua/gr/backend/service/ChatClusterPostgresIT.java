package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.dto.MessageDTO;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.support.PostgresImages;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/** Two backend instances sharing one PostgreSQL: chat events and presence must cross between them. */
@Testcontainers(disabledWithoutDocker = true)
class ChatClusterPostgresIT {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(PostgresImages.PGVECTOR);

    private static JdbcTemplate jdbc;
    private final ObjectMapper mapper = new ObjectMapper();
    private final ChatService chatService = mock(ChatService.class);
    private final UserRepository users = mock(UserRepository.class);
    private final User alice = user("alice");
    private final User bob = user("bob");
    private final List<PostgresChatCluster> clusters = new ArrayList<>();
    private ChatRealtime first;
    private ChatRealtime second;

    private record Socket(WebSocketSession session, BlockingQueue<JsonNode> inbox, BlockingQueue<CloseStatus> closed) {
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

    @BeforeAll
    static void schema() {
        var dataSource =
                new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V11__chat_presence.sql")).execute(dataSource);
        jdbc = new JdbcTemplate(dataSource);
    }

    @BeforeEach
    void start() {
        jdbc.update("DELETE FROM chat_presence");
        for (User u : List.of(alice, bob)) {
            when(users.findByUsername(u.getUsername())).thenReturn(Optional.of(u));
        }
        when(chatService.counterpartUsernames(any()))
                .thenAnswer(call -> Set.of(call.getArgument(0) == alice ? "bob" : "alice"));
        first = instance();
        second = instance();
    }

    @AfterEach
    void stop() {
        clusters.forEach(PostgresChatCluster::stop);
    }

    private ChatRealtime instance() {
        PostgresChatCluster cluster = new PostgresChatCluster(
                jdbc.getDataSource(),
                mapper,
                POSTGRES.getJdbcUrl(),
                POSTGRES.getUsername(),
                POSTGRES.getPassword(),
                Duration.ofSeconds(60));
        AuthSessionService sessions = org.mockito.Mockito.mock(AuthSessionService.class);
        org.mockito.Mockito.when(sessions.active(org.mockito.ArgumentMatchers.anyCollection()))
                .thenAnswer(i -> java.util.Set.copyOf(i.<java.util.Collection<?>>getArgument(0)));
        org.mockito.Mockito.when(
                        sessions.state(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.anyInt()))
                .thenReturn(AuthSessionService.SessionState.ACTIVE);
        ChatRealtime realtime = new ChatRealtime(mapper, chatService, users, cluster, sessions);
        cluster.start();
        clusters.add(cluster);
        return realtime;
    }

    private static User user(String name) {
        User u = new User();
        u.setUsername(name);
        u.setVerified(true);
        return u;
    }

    private Socket socket() throws Exception {
        WebSocketSession session = mock(WebSocketSession.class);
        BlockingQueue<JsonNode> inbox = new LinkedBlockingQueue<>();
        BlockingQueue<CloseStatus> closed = new LinkedBlockingQueue<>();
        when(session.getId()).thenReturn(UUID.randomUUID().toString());
        when(session.isOpen()).thenReturn(true);
        // A socket always carries the session version of the token it opened with.
        when(session.getAttributes())
                .thenReturn(Map.of(
                        ChatRealtime.EXPIRES_KEY,
                        Instant.now().plusSeconds(600),
                        ChatRealtime.TOKEN_VERSION_KEY,
                        0,
                        ChatRealtime.AUTH_SESSION_KEY,
                        UUID.randomUUID()));
        doAnswer(call -> inbox.add(mapper.readTree(((TextMessage) call.getArgument(0)).getPayload())))
                .when(session)
                .sendMessage(any());
        doAnswer(call -> closed.add(call.getArgument(0))).when(session).close(any());
        return new Socket(session, inbox, closed);
    }

    @Test
    void aMessageSavedOnOneInstanceReachesASocketOnTheOther() throws Exception {
        // Longer than the 8000 byte NOTIFY payload limit: only the id may travel through the database.
        String content = "ω".repeat(5_000);
        when(chatService.message(41L))
                .thenReturn(Optional.of(new MessageDTO(41L, content, "alice", "2026-11-26T10:00:00Z", null)));
        alice.setId(1);
        bob.setId(2);
        Project project = new Project();
        project.setId(7);
        ChatThread thread = new ChatThread(project, alice, bob, true, null);
        when(chatService.unreadCount(thread, bob)).thenReturn(1L);
        Socket b = socket();
        second.register("bob", b.session(), bob);

        first.messageSent(thread, alice, new MessageDTO(41L, content, "alice", "2026-11-26T10:00:00Z", null), false);

        JsonNode message = b.next("message");
        assertThat(message.path("projectId").asInt()).isEqualTo(7);
        assertThat(message.path("message").path("content").asText()).isEqualTo(content);
        assertThat(b.next("unread").path("count").asInt()).isEqualTo(1);
    }

    @Test
    void presenceCoversEveryInstance() throws Exception {
        Socket a1 = socket();
        Socket a2 = socket();
        Socket b = socket();
        second.register("bob", b.session(), bob);
        first.register("alice", a1.session(), alice);
        assertThat(b.next("presence").path("online").asBoolean()).isTrue();
        assertThat(a1.next("presence").path("username").asText()).isEqualTo("bob");

        second.register("alice", a2.session(), alice);
        first.unregister("alice", a1.session().getId(), alice);
        assertThat(b.inbox().poll(1, TimeUnit.SECONDS))
                .as("still online on the other instance")
                .isNull();

        second.unregister("alice", a2.session().getId(), alice);
        assertThat(b.next("presence").path("online").asBoolean()).isFalse();
    }

    @Test
    void usersOfAnInstanceThatStopsReportingGoOffline() throws Exception {
        Socket a = socket();
        Socket b = socket();
        second.register("bob", b.session(), bob);
        first.register("alice", a.session(), alice);
        b.next("presence");
        jdbc.update("UPDATE chat_presence SET seen_at = now() - interval '5 minutes' WHERE username = 'alice'");

        second.heartbeat();

        assertThat(b.next("presence").path("online").asBoolean()).isFalse();
    }

    @Test
    void losingTheListenConnectionClosesSocketsSoClientsRefetch() throws Exception {
        Socket b = socket();
        second.register("bob", b.session(), bob);

        jdbc.queryForList("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query LIKE 'LISTEN%'");

        CloseStatus status = b.closed().poll(20, TimeUnit.SECONDS);
        assertThat(status).isEqualTo(CloseStatus.SERVICE_RESTARTED);
    }
}
