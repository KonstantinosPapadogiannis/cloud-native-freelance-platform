package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ConversationDTO;
import dit.hua.gr.backend.dto.MessageDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import org.hibernate.Hibernate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import dit.hua.gr.backend.util.IsoTime;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;

/** Chat rules. Who may call is decided by {@code @access.isChatParticipant}; this class decides the project state. */
@Service
public class ChatService {
    public static final int MAX_PAGE_SIZE = 100;

    private final ChatMessageRepository chatMessageRepository;
    private final ProjectRepository projectRepository;

    private final NotificationService notificationService;

    public ChatService(ChatMessageRepository chatMessageRepository, ProjectRepository projectRepository,
                       NotificationService notificationService) {
        this.notificationService = notificationService;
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

    /**
     * The user's chat inbox, newest conversation first; projects without messages come last, by title.
     * One query per conversation for the last message is accepted: a user has few active projects.
     */
    @Transactional(readOnly = true)
    public List<ConversationDTO> conversationsFor(User user) {
        return projectRepository.findChatProjectsFor(user).stream()
                .map(project -> {
                    ChatMessage last = chatMessageRepository
                            .findFirstByProjectOrderByTimestampDescIdDesc(project).orElse(null);
                    User counterpart = Objects.equals(project.getClient().getId(), user.getId())
                            ? project.getFreelancer() : project.getClient();
                    return new Conversation(new ConversationDTO(project.getId(), project.getTitle(),
                            project.getProjectStatus(),
                            counterpart.getUsername(),
                            last == null ? null : last.getContent(),
                            last == null ? null : IsoTime.format(last.getTimestamp()),
                            last == null ? null : last.getSender().getUsername(),
                            chatMessageRepository.countByProjectAndSenderNotAndReadAtIsNull(project, user)), last);
                })
                .sorted(Comparator
                        .comparing((Conversation c) -> c.last() == null ? null : c.last().getTimestamp(),
                                Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(c -> c.dto().projectTitle()))
                .map(Conversation::dto)
                .toList();
    }

    /** One message as the API returns it, for live delivery. */
    @Transactional(readOnly = true)
    public Optional<MessageDTO> message(Long messageId) {
        return chatMessageRepository.findById(messageId).map(MessageDTO::from);
    }

    /** Marks the counterpart's messages, and the notification about them, as read by {@code reader}. */
    @Transactional
    public ReadResult markRead(Integer projectId, User reader) {
        LocalDateTime now = LocalDateTime.now();
        int updated = chatMessageRepository.markRead(requireProject(projectId), reader, now);
        notificationService.markMessageNotificationsRead(reader, projectId);
        return new ReadResult(updated, IsoTime.format(now));
    }

    public record ReadResult(int updated, String readAt) {
    }

    /** The other participant of the project's chat, or empty when the user is not a participant (or there is no chat). */
    @Transactional(readOnly = true)
    public Optional<User> counterpartOf(Integer projectId, User user) {
        return projectRepository.findById(projectId)
                .filter(p -> p.getFreelancer() != null
                        && (p.getProjectStatus() == ProjectStatus.IN_PROGRESS || p.getProjectStatus() == ProjectStatus.COMPLETED))
                .flatMap(p -> {
                    if (Objects.equals(p.getClient().getId(), user.getId())) {
                        return Optional.of(p.getFreelancer());
                    }
                    if (Objects.equals(p.getFreelancer().getId(), user.getId())) {
                        return Optional.of(p.getClient());
                    }
                    return Optional.empty();
                })
                // Callers read the user after this transaction, so a lazy reference must be resolved here.
                .map(other -> (User) Hibernate.unproxy(other));
    }

    /** Usernames of everyone the user shares a chat with. */
    @Transactional(readOnly = true)
    public Set<String> counterpartUsernames(User user) {
        Set<String> names = new HashSet<>();
        for (Project p : projectRepository.findChatProjectsFor(user)) {
            User other = Objects.equals(p.getClient().getId(), user.getId()) ? p.getFreelancer() : p.getClient();
            names.add(other.getUsername());
        }
        return names;
    }

    /** Unread messages the user has in one project. */
    @Transactional(readOnly = true)
    public long unreadCount(Integer projectId, User user) {
        return chatMessageRepository.countByProjectAndSenderNotAndReadAtIsNull(requireProject(projectId), user);
    }

    private record Conversation(ConversationDTO dto, ChatMessage last) {
    }

    public record MessagePage(List<ChatMessage> messages, long total) {
    }

    private Project requireProject(Integer projectId) {
        return projectRepository.findById(projectId).orElseThrow(() ->
                new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project " + projectId + " not found"));
    }
}
