package dit.hua.gr.backend.config;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.ChatRealtime;
import dit.hua.gr.backend.service.ChatService;
import dit.hua.gr.backend.service.JwtService;
import dit.hua.gr.backend.service.UserDetailsServiceImp;
import dit.hua.gr.backend.service.UserService;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

class ChatWebSocketHandlerTest {

    private final JwtService jwtService = mock(JwtService.class);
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
        when(jwtService.extractClaim(any(), any(java.util.function.Function.class)))
                .thenReturn(new Date(System.currentTimeMillis() + 60_000));
        when(detailsService.loadUserByUsername("anna")).thenReturn(details);
        when(userService.findUserByUsername("anna")).thenReturn(Optional.of(user));
        when(session.getAttributes()).thenReturn(attributes);
        handler = new ChatWebSocketHandler(new ObjectMapper(), jwtService, detailsService, userService, realtime,
                chatService);
    }

    private void frame(String json) throws Exception {
        handler.handleMessage(session, new TextMessage(json));
    }

    @Test
    void aServerFailureWhileRegisteringDoesNotRejectTheToken() throws Exception {
        when(realtime.register("anna", session, user)).thenThrow(new IllegalStateException("database down"));

        frame("{\"type\":\"auth\",\"token\":\"good\"}");

        verify(realtime).close(session, CloseStatus.SERVER_ERROR);
    }
}
