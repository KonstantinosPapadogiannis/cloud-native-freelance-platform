package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/** Chat rules. Who may call is decided by {@code @access.isChatParticipant}; this class decides the project state. */
@Service
public class ChatService {
    private final ChatMessageRepository chatMessageRepository;
    private final ProjectRepository projectRepository;

    public ChatService(ChatMessageRepository chatMessageRepository, ProjectRepository projectRepository) {
        this.chatMessageRepository = chatMessageRepository;
        this.projectRepository = projectRepository;
    }

    /** Sending is only possible while the project is IN_PROGRESS with an assigned freelancer. */
    @Transactional
    public ChatMessage saveMessage(Integer projectId, User sender, String content) {
        Project project = requireProject(projectId);
        if (project.getFreelancer() == null || project.getProjectStatus() != ProjectStatus.IN_PROGRESS) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.CHAT_UNAVAILABLE,
                    "Chat is open only while the project is in progress with an assigned freelancer");
        }
        ChatMessage message = new ChatMessage();
        message.setProject(project);
        message.setSender(sender);
        message.setContent(content);
        return chatMessageRepository.save(message);
    }

    @Transactional(readOnly = true)
    public List<ChatMessage> getMessagesByProject(Integer projectId) {
        Project project = requireProject(projectId);
        if (project.getFreelancer() == null) {
            return List.of();
        }
        return chatMessageRepository.findByProjectOrderByTimestampAsc(project);
    }

    private Project requireProject(Integer projectId) {
        return projectRepository.findById(projectId).orElseThrow(() ->
                new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project " + projectId + " not found"));
    }
}
