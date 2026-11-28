package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.UserRepository;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.WebSocketSession;

class ChatRealtimeTest {

    private final ChatCluster cluster = mock(ChatCluster.class);
    private final UserRepository users = mock(UserRepository.class);
    private final User user = mock(User.class);
    private ChatRealtime realtime;

    @BeforeEach
    void setUp() {
        when(user.isEnabled()).thenReturn(true);
        when(users.findByUsername("anna")).thenReturn(Optional.of(user));
        realtime = new ChatRealtime(new ObjectMapper(), mock(ChatService.class), users, cluster);
    }

    private static WebSocketSession session(String id) {
        WebSocketSession session = mock(WebSocketSession.class);
        Map<String, Object> attributes = new HashMap<>();
        attributes.put(ChatRealtime.EXPIRES_KEY, Instant.now().plusSeconds(60));
        when(session.getId()).thenReturn(id);
        when(session.isOpen()).thenReturn(true);
        when(session.getAttributes()).thenReturn(attributes);
        return session;
    }

    @Test
    void aSocketOpeningWhileTheLastOneLeavesJoinsAfterTheLeave() throws Exception {
        List<String> calls = new CopyOnWriteArrayList<>();
        CountDownLatch leaving = new CountDownLatch(1);
        CountDownLatch finishLeave = new CountDownLatch(1);
        when(cluster.join("anna")).thenAnswer(i -> calls.add("join"));
        when(cluster.leave("anna")).thenAnswer(i -> {
            leaving.countDown();
            finishLeave.await(2, TimeUnit.SECONDS);
            calls.add("leave");
            return false;
        });
        realtime.register("anna", session("1"), user);

        Thread leave = new Thread(() -> realtime.unregister("anna", "1", user));
        leave.start();
        assertThat(leaving.await(2, TimeUnit.SECONDS)).isTrue();
        Thread join = new Thread(() -> realtime.register("anna", session("2"), user));
        join.start();
        join.join(300);
        finishLeave.countDown();
        leave.join(2_000);
        join.join(2_000);

        assertThat(calls).containsExactly("join", "leave", "join");
    }

    @Test
    void aFailedRegistrationLeavesNoSocketBehind() throws Exception {
        WebSocketSession broken = session("1");
        when(cluster.join("anna")).thenThrow(new IllegalStateException("database down")).thenReturn(true);

        assertThatThrownBy(() -> realtime.register("anna", broken, user)).isInstanceOf(IllegalStateException.class);
        realtime.onEvent(new ChatCluster.Envelope("anna", Map.of("type", "typing"), null));
        verify(broken, never()).sendMessage(any());

        // The next socket is the user's first again.
        realtime.register("anna", session("2"), user);
        verify(cluster, times(2)).join("anna");
    }

    @Test
    void aUserCannotHoldUnlimitedSockets() throws Exception {
        for (int i = 0; i < ChatRealtime.MAX_SOCKETS_PER_USER; i++) {
            realtime.register("anna", session("s" + i), user);
        }
        WebSocketSession extra = session("extra");

        assertThatThrownBy(() -> realtime.register("anna", extra, user))
                .isInstanceOf(ChatRealtime.TooManySockets.class);
        realtime.onEvent(new ChatCluster.Envelope("anna", Map.of("type", "typing"), null));
        verify(extra, never()).sendMessage(any());

        // Closing one makes room again.
        realtime.unregister("anna", "s0", user);
        realtime.register("anna", session("again"), user);
    }

    @Test
    void aSocketOpenedBeforeAPasswordResetIsClosedOnItsNextFrame() throws Exception {
        WebSocketSession open = session("1");
        open.getAttributes().put(ChatRealtime.TOKEN_VERSION_KEY, 0);
        when(user.getTokenVersion()).thenReturn(1);

        assertThat(realtime.ensureAuthorized(open, "anna")).isFalse();
        verify(open).close(ChatRealtime.UNAUTHORIZED);
    }

    @Test
    void anIdleSocketOpenedBeforeAPasswordResetIsClosedByTheHeartbeat() throws Exception {
        WebSocketSession idle = session("1");
        idle.getAttributes().put(ChatRealtime.TOKEN_VERSION_KEY, 0);
        realtime.register("anna", idle, user);
        when(user.getTokenVersion()).thenReturn(1);

        realtime.heartbeat();

        verify(idle).close(ChatRealtime.UNAUTHORIZED);
    }

    @Test
    void aSocketOfTheCurrentVersionStaysOpen() throws Exception {
        WebSocketSession open = session("1");
        open.getAttributes().put(ChatRealtime.TOKEN_VERSION_KEY, 2);
        when(user.getTokenVersion()).thenReturn(2);
        realtime.register("anna", open, user);

        realtime.heartbeat();

        assertThat(realtime.ensureAuthorized(open, "anna")).isTrue();
        verify(open, never()).close(any());
    }
}
