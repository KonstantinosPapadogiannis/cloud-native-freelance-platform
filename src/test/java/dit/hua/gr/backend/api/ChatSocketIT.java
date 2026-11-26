package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.service.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.time.LocalDate;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/** Real sockets against a random port: auth frame, live messages, typing, read receipts, presence. */
@SpringBootTest(classes = BackendApplication.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class ChatSocketIT {
    private static final AtomicInteger SEQ = new AtomicInteger();

    @LocalServerPort int port;
    @Autowired UserRepository users;
    @Autowired ProjectRepository projects;
    @Autowired JwtService jwt;
    @Autowired ObjectMapper mapper;
    @Autowired TestRestTemplate rest;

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

    private record Client(WebSocketSession session, BlockingQueue<JsonNode> inbox) {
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
        BlockingQueue<JsonNode> inbox = new LinkedBlockingQueue<>();
        WebSocketSession s = new StandardWebSocketClient().execute(new TextWebSocketHandler() {
            @Override
            protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
                inbox.add(mapper.readTree(message.getPayload()));
            }
        }, "ws://localhost:" + port + "/api/ws/chat").get(5, TimeUnit.SECONDS);
        Client c = new Client(s, inbox);
        c.send("{\"type\":\"auth\",\"token\":\"" + jwt.generateToken(u) + "\"}");
        c.next("ready");
        return c;
    }

    @Test
    void liveMessageTypingReadAndPresence() throws Exception {
        User client = user("client", Role.CLIENT);
        User freelancer = user("freelancer", Role.FREELANCER);
        Project p = new Project();
        p.setTitle("T");
        p.setDescription("D");
        p.setBudget(10.0);
        p.setDeadline(LocalDate.now().plusDays(5));
        p.setClient(client);
        p.setFreelancer(freelancer);
        p.setProjectStatus(ProjectStatus.IN_PROGRESS);
        p = projects.save(p);

        Client c = connect(client);
        Client f = connect(freelancer);
        assertThat(c.next("presence").path("username").asText()).isEqualTo(freelancer.getUsername());

        f.send("{\"type\":\"typing\",\"projectId\":" + p.getId() + ",\"typing\":true}");
        JsonNode typing = c.next("typing");
        assertThat(typing.path("username").asText()).isEqualTo(freelancer.getUsername());
        assertThat(typing.path("typing").asBoolean()).isTrue();

        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(jwt.generateToken(client));
        h.setContentType(MediaType.APPLICATION_JSON);
        rest.postForEntity("/api/chat/" + p.getId() + "/send", new HttpEntity<>("{\"content\":\"hi\"}", h), String.class);
        assertThat(f.next("message").path("message").path("content").asText()).isEqualTo("hi");
        assertThat(f.next("unread").path("count").asInt()).isEqualTo(1);

        f.send("{\"type\":\"read\",\"projectId\":" + p.getId() + "}");
        assertThat(c.next("read").path("reader").asText()).isEqualTo(freelancer.getUsername());

        f.session().close(CloseStatus.NORMAL);
        JsonNode offline = c.next("presence");
        assertThat(offline.path("online").asBoolean()).isFalse();
        c.session().close();
    }

    @Test
    void badTokenIsRejected() throws Exception {
        BlockingQueue<CloseStatus> closed = new LinkedBlockingQueue<>();
        WebSocketSession s = new StandardWebSocketClient().execute(new TextWebSocketHandler() {
            @Override
            public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
                closed.add(status);
            }
        }, "ws://localhost:" + port + "/api/ws/chat").get(5, TimeUnit.SECONDS);
        s.sendMessage(new TextMessage("{\"type\":\"auth\",\"token\":\"nope\"}"));
        CloseStatus status = closed.poll(5, TimeUnit.SECONDS);
        assertThat(status).isNotNull();
        assertThat(status.getCode()).isEqualTo(4401);
    }
}
