package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Chat rules. Who may call is decided by {@code @access.isChatParticipant}; this class decides the project state. */
@Service
public class ChatService {
    public static final int MAX_PAGE_SIZE = 100;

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

    /** One page of history: the newest {@code size} messages of page {@code page}, in ascending time order. */
    @Transactional(readOnly = true)
    public MessagePage getMessages(Integer projectId, int page, int size) {
        if (page < 0 || size < 1) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                    "page must be >= 0 and size must be >= 1");
        }
        Project project = requireProject(projectId);
        if (project.getFreelancer() == null) {
            return new MessagePage(List.of(), 0);
        }
        PageRequest request = PageRequest.of(page, Math.min(size, MAX_PAGE_SIZE),
                Sort.by(Sort.Direction.DESC, "timestamp", "id"));
        Page<ChatMessage> result = chatMessageRepository.findByProject(project, request);
        List<ChatMessage> ascending = new ArrayList<>(result.getContent());
        Collections.reverse(ascending);
        return new MessagePage(ascending, result.getTotalElements());
    }

    public record MessagePage(List<ChatMessage> messages, long total) {
    }

    private Project requireProject(Integer projectId) {
        return projectRepository.findById(projectId).orElseThrow(() ->
                new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project " + projectId + " not found"));
    }
}
