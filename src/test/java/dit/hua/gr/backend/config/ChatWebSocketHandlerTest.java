package dit.hua.gr.backend.config;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.AuthSessionService;
import dit.hua.gr.backend.service.AuthSessionService.SessionState;
import dit.hua.gr.backend.service.ChatRealtime;
import dit.hua.gr.backend.service.ChatService;
import dit.hua.gr.backend.service.JwtService;
import dit.hua.gr.backend.service.UserDetailsServiceImp;
import dit.hua.gr.backend.service.UserService;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.RejectedExecutionException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

class ChatWebSocketHandlerTest {

    private static final UUID SID = UUID.randomUUID();
    private static final UUID IDLE_SID = UUID.randomUUID();

    private final JwtService jwtService = mock(JwtService.class);
    private final AuthSessionService sessions = mock(AuthSessionService.class);
    private final ChatRealtime realtime = mock(ChatRealtime.class);
    private final ChatService chatService = mock(ChatService.class);
    private final WebSocketSession session = mock(WebSocketSession.class);
    private final Map<String, Object> attributes = new HashMap<>();
    private final User user = mock(User.class);
    private ChatWebSocketHandler handler;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        UserDetailsServiceImp detailsService = mock(UserDetailsServiceImp.class);
        UserService userService = mock(UserService.class);
        UserDetails details = mock(UserDetails.class);
        when(details.isEnabled()).thenReturn(true);
        when(user.getUsername()).thenReturn("anna");
        when(jwtService.extractUsername("good")).thenReturn("anna");
        when(jwtService.isValid("good", details)).thenReturn(true);
        when(user.getId()).thenReturn(7);
        when(jwtService.extractSessionId("good")).thenReturn(Optional.of(SID));
        when(sessions.state(SID, 7)).thenReturn(SessionState.ACTIVE);
        for (String token : new String[] {"nosid", "idle"}) {
            when(jwtService.extractUsername(token)).thenReturn("anna");
            when(jwtService.isValid(token, details)).thenReturn(true);
        }
        when(jwtService.extractSessionId("nosid")).thenReturn(Optional.empty());
        when(jwtService.extractSessionId("idle")).thenReturn(Optional.of(IDLE_SID));
        when(sessions.state(IDLE_SID, 7)).thenReturn(SessionState.IDLE);
        when(jwtService.extractClaim(any(), any(java.util.function.Function.class)))
                .thenReturn(new Date(System.currentTimeMillis() + 60_000));
        when(detailsService.loadUserByUsername("anna")).thenReturn(details);
        when(userService.findUserByUsername("anna")).thenReturn(Optional.of(user));
        when(session.getAttributes()).thenReturn(attributes);
        handler = new ChatWebSocketHandler(
                new ObjectMapper(), jwtService, sessions, detailsService, userService, realtime, chatService);
    }

    private void frame(String json) throws Exception {
        handler.handleMessage(session, new TextMessage(json));
    }

    @Test
    void tokenWithoutLiveSessionIsRejected() throws Exception {
        frame("{\"type\":\"auth\",\"token\":\"nosid\"}");
        frame("{\"type\":\"auth\",\"token\":\"idle\"}");

        verify(realtime, times(2)).close(session, ChatRealtime.UNAUTHORIZED);
        verify(realtime, never()).register(anyString(), any(), any());
    }

    @Test
    void theSocketRemembersItsSignInSession() throws Exception {
        frame("{\"type\":\"auth\",\"token\":\"good\"}");

        org.assertj.core.api.Assertions.assertThat(attributes.get(ChatRealtime.AUTH_SESSION_KEY))
                .isEqualTo(SID);
    }

    @Test
    void aServerFailureWhileRegisteringDoesNotRejectTheToken() throws Exception {
        when(realtime.register("anna", session, user)).thenThrow(new IllegalStateException("database down"));

        frame("{\"type\":\"auth\",\"token\":\"good\"}");

        verify(realtime).close(session, CloseStatus.SERVER_ERROR);
    }

    @Test
    void oneSocketTooManyIsRefusedWithoutRejectingTheToken() throws Exception {
        when(realtime.register("anna", session, user)).thenThrow(new ChatRealtime.TooManySockets());

        frame("{\"type\":\"auth\",\"token\":\"good\"}");

        verify(realtime).close(session, CloseStatus.POLICY_VIOLATION);
    }

    @Test
    void theSocketKeepsTheVersionOfTheTokenNotOfAFresherUserRow() throws Exception {
        // A reset landing between the two lookups must not turn an old token into a current one.
        when(jwtService.extractTokenVersion("good")).thenReturn(0);
        when(user.getTokenVersion()).thenReturn(1);

        frame("{\"type\":\"auth\",\"token\":\"good\"}");

        org.assertj.core.api.Assertions.assertThat(attributes.get(ChatRealtime.TOKEN_VERSION_KEY))
                .isEqualTo(0);
    }

    private void authenticated() throws Exception {
        when(realtime.register("anna", session, user)).thenReturn(session);
        when(realtime.ensureAuthorized(session, "anna")).thenReturn(true);
        frame("{\"type\":\"auth\",\"token\":\"good\"}");
    }

    @Test
    void typingAndReadFloodsStopBeforeTheDatabase() throws Exception {
        authenticated();
        when(chatService.thread(7, null, user)).thenReturn(Optional.empty());

        for (int i = 0; i < 100; i++) {
            frame("{\"type\":\"typing\",\"projectId\":7,\"typing\":true}");
            frame("{\"type\":\"read\",\"projectId\":7}");
            frame("{\"type\":\"ping\"}");
            frame("{\"type\":\"nonsense\"}");
        }

        verify(realtime, times(10)).typing(7, null, user, true);
        verify(chatService, times(30)).thread(7, null, user);
        // Each accepted frame costs one account check; the rest cost nothing.
        verify(realtime, times(10 + 30 + 5)).ensureAuthorized(session, "anna");
    }

    @Test
    void shutdownStopsTheAuthTimeoutTimer() {
        handler.destroy();

        assertThatThrownBy(() -> handler.afterConnectionEstablished(session))
                .isInstanceOf(RejectedExecutionException.class);
    }
}
