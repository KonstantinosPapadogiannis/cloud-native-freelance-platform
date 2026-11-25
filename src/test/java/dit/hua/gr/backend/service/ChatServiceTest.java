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
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class ChatServiceTest {

    @Mock ChatMessageRepository chatMessageRepository;
    @Mock ProjectRepository projectRepository;

    @InjectMocks ChatService chatService;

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

    @Test
    void saveMessageStoresMessageForClientAndFreelancer() {
        when(projectRepository.findById(1)).thenReturn(Optional.of(project));
        when(chatMessageRepository.save(any(ChatMessage.class))).thenAnswer(i -> i.getArgument(0));

        ChatMessage fromClient = chatService.saveMessage(1, client, "hello");
        ChatMessage fromFreelancer = chatService.saveMessage(1, freelancer, "hi");

        assertEquals("hello", fromClient.getContent());
        assertEquals(client, fromClient.getSender());
        assertEquals(freelancer, fromFreelancer.getSender());
        verify(chatMessageRepository, times(2)).save(any(ChatMessage.class));
    }

    @Test
    void saveMessageOnUnknownProjectThrowsNotFound() {
        when(projectRepository.findById(9)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> chatService.saveMessage(9, client, "x"));

        assertEquals(ErrorCode.NOT_FOUND, ex.getCode());
    }

    @Test
    void saveMessageWithoutAssignedFreelancerThrowsChatUnavailable() {
        project.setFreelancer(null);
        when(projectRepository.findById(1)).thenReturn(Optional.of(project));

        ApiException ex = assertThrows(ApiException.class, () -> chatService.saveMessage(1, client, "x"));

        assertEquals(ErrorCode.CHAT_UNAVAILABLE, ex.getCode());
        verify(chatMessageRepository, never()).save(any(ChatMessage.class));
    }

    @Test
    void saveMessageOnCompletedProjectThrowsChatUnavailable() {
        project.setProjectStatus(ProjectStatus.COMPLETED);
        when(projectRepository.findById(1)).thenReturn(Optional.of(project));

        ApiException ex = assertThrows(ApiException.class, () -> chatService.saveMessage(1, client, "x"));

        assertEquals(ErrorCode.CHAT_UNAVAILABLE, ex.getCode());
    }

    @Test
    void getMessagesReturnsProjectMessages() {
        ChatMessage m = new ChatMessage();
        m.setContent("hi");
        m.setTimestamp(LocalDateTime.now());
        when(projectRepository.findById(1)).thenReturn(Optional.of(project));
        when(chatMessageRepository.findByProjectOrderByTimestampAsc(project)).thenReturn(List.of(m));

        assertEquals(List.of(m), chatService.getMessagesByProject(1));
    }

    @Test
    void getMessagesWithoutFreelancerReturnsEmptyList() {
        project.setFreelancer(null);
        when(projectRepository.findById(1)).thenReturn(Optional.of(project));

        assertTrue(chatService.getMessagesByProject(1).isEmpty());
        verify(chatMessageRepository, never()).findByProjectOrderByTimestampAsc(any());
    }

    @Test
    void getMessagesOnUnknownProjectThrowsNotFound() {
        when(projectRepository.findById(9)).thenReturn(Optional.empty());

        ApiException ex = assertThrows(ApiException.class, () -> chatService.getMessagesByProject(9));

        assertEquals(ErrorCode.NOT_FOUND, ex.getCode());
    }
}
