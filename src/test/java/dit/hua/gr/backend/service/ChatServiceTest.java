package dit.hua.gr.backend.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

@ExtendWith(MockitoExtension.class)
class ChatServiceTest {

    @Mock
    ChatMessageRepository chatMessageRepository;

    @Mock
    ProjectRepository projectRepository;

    @Mock
    ChatThreads threads;

    @Mock
    NotificationService notificationService;

    @InjectMocks
    ChatService chatService;

    User client, freelancer;
    Project project;

    @BeforeEach
    void setUp() {
        client = user(1, "client", Role.CLIENT);
        freelancer = user(2, "freelancer", Role.FREELANCER);
        project = new Project();
        project.setId(1);
        project.setTitle("Test Project");
        project.setClient(client);
        project.setFreelancer(freelancer);
        project.setProjectStatus(ProjectStatus.IN_PROGRESS);
    }

    private static User user(int id, String name, Role role) {
        User u = new User();
        u.setId(id);
        u.setUsername(name);
        u.setRole(role);
        return u;
    }

    private void thread(User caller, User assigned, ChatBlock block) {
        when(threads.find(1, null, caller))
                .thenReturn(Optional.of(new ChatThread(project, client, assigned, true, block)));
    }

    @Test
    void saveMessageStoresTheMessageInTheConversation() {
        thread(client, freelancer, null);
        when(chatMessageRepository.save(any(ChatMessage.class))).thenAnswer(i -> i.getArgument(0));

        ChatService.Sent sent = chatService.saveMessage(1, null, client, "hello", null);

        assertEquals("hello", sent.message().getContent());
        assertEquals(client, sent.message().getSender());
        assertEquals(freelancer, sent.message().getFreelancer());
        assertTrue(sent.first());
        verify(notificationService).notifyNewMessage(eq(freelancer), eq(1), anyMap());
    }

    @Test
    void saveMessageOutsideOnesOwnConversationIsForbidden() {
        when(threads.find(9, null, client)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> chatService.saveMessage(9, null, client, "x", null));

        assertEquals(ErrorCode.FORBIDDEN, ex.getCode());
    }

    @Test
    void saveMessageInABlockedConversationThrowsChatUnavailable() {
        thread(client, freelancer, ChatBlock.PROJECT_CLOSED);

        ApiException ex = assertThrows(ApiException.class, () -> chatService.saveMessage(1, null, client, "x", null));

        assertEquals(ErrorCode.CHAT_UNAVAILABLE, ex.getCode());
        verify(chatMessageRepository, never()).save(any(ChatMessage.class));
    }

    @Test
    void getMessagesReturnsNewestPageInAscendingOrder() {
        ChatMessage older = message("older", LocalDateTime.now().minusMinutes(1));
        ChatMessage newer = message("newer", LocalDateTime.now());
        thread(client, freelancer, null);
        when(chatMessageRepository.findByProjectAndFreelancer(eq(project), eq(freelancer), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(newer, older), PageRequest.of(0, 50), 2));

        ChatService.MessagePage page = chatService.getMessages(1, null, client, 0, 50);

        assertEquals(List.of(older, newer), page.messages());
        assertEquals(2, page.total());
    }

    @Test
    void hugeSizeIsClampedToOneHundred() {
        thread(client, freelancer, null);
        when(chatMessageRepository.findByProjectAndFreelancer(eq(project), eq(freelancer), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of()));

        chatService.getMessages(1, null, client, 0, 100000);

        ArgumentCaptor<Pageable> captor = ArgumentCaptor.forClass(Pageable.class);
        verify(chatMessageRepository).findByProjectAndFreelancer(eq(project), eq(freelancer), captor.capture());
        assertEquals(100, captor.getValue().getPageSize());
    }

    @Test
    void invalidPagingThrowsValidationFailed() {
        for (int[] pageSize : new int[][] {{-1, 10}, {0, 0}, {0, -1}}) {
            ApiException ex = assertThrows(
                    ApiException.class, () -> chatService.getMessages(1, null, client, pageSize[0], pageSize[1]));
            assertEquals(ErrorCode.VALIDATION_FAILED, ex.getCode());
        }
    }

    @Test
    void getMessagesWithNobodyAssignedReturnsEmptyPage() {
        thread(client, null, ChatBlock.NOT_ASSIGNED);

        ChatService.MessagePage page = chatService.getMessages(1, null, client, 0, 50);

        assertTrue(page.messages().isEmpty());
        assertEquals(0, page.total());
        verifyNoInteractions(chatMessageRepository);
    }

    private static ChatMessage message(String content, LocalDateTime at) {
        ChatMessage m = new ChatMessage();
        m.setContent(content);
        m.setTimestamp(at);
        return m;
    }
}
