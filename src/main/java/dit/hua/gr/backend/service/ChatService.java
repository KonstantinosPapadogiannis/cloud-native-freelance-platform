package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ConversationDTO;
import dit.hua.gr.backend.dto.MessageDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.util.IsoTime;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

/** Messages and the inbox. Who may read or write a conversation is decided by {@link ChatThreads}. */
@Service
public class ChatService {
    public static final int MAX_PAGE_SIZE = 100;

    private final ChatMessageRepository chatMessageRepository;
    private final ProjectRepository projectRepository;
    private final NotificationService notificationService;
    private final ChatThreads threads;
    private final MinioService minio;

    public ChatService(
            ChatMessageRepository chatMessageRepository,
            ProjectRepository projectRepository,
            NotificationService notificationService,
            ChatThreads threads,
            MinioService minio) {
        this.chatMessageRepository = chatMessageRepository;
        this.projectRepository = projectRepository;
        this.notificationService = notificationService;
        this.threads = threads;
        this.minio = minio;
    }

    /** The conversation as the user sees it, or empty when it is not theirs. */
    @Transactional(readOnly = true)
    public Optional<ChatThread> thread(Integer projectId, String freelancer, User user) {
        return threads.find(projectId, freelancer, user);
    }

    @Transactional
    public Sent saveMessage(Integer projectId, String freelancer, User sender, String content, MultipartFile file) {
        ChatThread thread = requireThread(projectId, freelancer, sender);
        if (!thread.canSend()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorCode.CHAT_UNAVAILABLE,
                    "This conversation is not open for sending: " + thread.block());
        }
        boolean first = !chatMessageRepository.existsByProjectAndFreelancer(thread.project(), thread.freelancer());
        ChatMessage message = new ChatMessage();
        message.setProject(thread.project());
        message.setFreelancer(thread.freelancer());
        message.setSender(sender);
        message.setContent(content);
        if (file != null) {
            store(message, projectId, file);
        }
        ChatMessage saved = chatMessageRepository.save(message);
        // One transaction: if the notification fails, the message is not kept and a retry sends it once.
        notificationService.notifyNewMessage(
                thread.counterpart(sender),
                projectId,
                Map.of(
                        "projectId",
                        String.valueOf(projectId),
                        "projectTitle",
                        thread.project().getTitle(),
                        "freelancer",
                        thread.freelancer().getUsername(),
                        "username",
                        sender.getUsername()));
        return new Sent(saved, thread, first);
    }

    /** Uploads the file, and removes it again if the message is not committed. */
    private void store(ChatMessage message, Integer projectId, MultipartFile file) {
        ChatAttachments.Checked checked = ChatAttachments.check(file);
        String key = "chat/" + projectId + "/" + UUID.randomUUID() + "." + checked.extension();
        minio.uploadAttachment(file, key, checked.contentType());
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) {
                    minio.deleteQuietly(key);
                }
            }
        });
        message.attach(key, checked.name(), checked.contentType(), file.getSize());
    }

    /** The file of one message, for a participant of the conversation it belongs to. */
    @Transactional(readOnly = true)
    public StoredAttachment attachment(Integer projectId, String freelancer, User reader, Long messageId) {
        ChatThread thread = requireThread(projectId, freelancer, reader);
        return attachment(thread.project(), thread.freelancer(), messageId);
    }

    /** One conversation's attachment, without any permission check: the caller has already decided that. */
    @Transactional(readOnly = true)
    public StoredAttachment attachment(Project project, User freelancer, Long messageId) {
        return Optional.ofNullable(freelancer)
                .flatMap(f -> chatMessageRepository.findByIdAndProjectAndFreelancer(messageId, project, f))
                .filter(m -> m.getAttachmentKey() != null)
                .map(m -> new StoredAttachment(m.getAttachmentKey(), m.getAttachmentName(), m.getAttachmentType()))
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No such attachment in this conversation"));
    }

    /** One page of history: the newest {@code size} messages of page {@code page}, in ascending time order. */
    @Transactional(readOnly = true)
    public MessagePage getMessages(Integer projectId, String freelancer, User reader, int page, int size) {
        PageRequest request = pageRequest(page, size);
        ChatThread thread = requireThread(projectId, freelancer, reader);
        if (thread.freelancer() == null) {
            return new MessagePage(List.of(), 0);
        }
        return history(thread.project(), thread.freelancer(), request);
    }

    /** One page of a conversation, without any permission check: the caller has already decided that. */
    @Transactional(readOnly = true)
    public MessagePage history(Project project, User freelancer, int page, int size) {
        return history(project, freelancer, pageRequest(page, size));
    }

    private static PageRequest pageRequest(int page, int size) {
        if (page < 0 || size < 1) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "page must be >= 0 and size must be >= 1");
        }
        return PageRequest.of(page, Math.min(size, MAX_PAGE_SIZE), Sort.by(Sort.Direction.DESC, "timestamp", "id"));
    }

    private MessagePage history(Project project, User freelancer, PageRequest request) {
        Page<ChatMessage> result = chatMessageRepository.findByProjectAndFreelancer(project, freelancer, request);
        List<ChatMessage> ascending = new ArrayList<>(result.getContent());
        Collections.reverse(ascending);
        return new MessagePage(ascending, result.getTotalElements());
    }

    /** One conversation as an inbox row, including one with no messages yet. */
    @Transactional(readOnly = true)
    public ConversationDTO conversation(Integer projectId, String freelancer, User user) {
        ChatThread thread = requireThread(projectId, freelancer, user);
        if (thread.freelancer() == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No conversation for this project");
        }
        return row(thread, user).dto();
    }

    /**
     * The user's chat inbox, newest conversation first; conversations without messages come last, by title.
     * A few queries per conversation are accepted: a user has few of them.
     */
    @Transactional(readOnly = true)
    public List<ConversationDTO> conversationsFor(User user) {
        return threadsOf(user).stream()
                .map(thread -> row(thread, user))
                .sorted(Comparator.comparing(
                                (Conversation c) ->
                                        c.last() == null ? null : c.last().getTimestamp(),
                                Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(c -> c.dto().projectTitle())
                        .thenComparing(c -> c.dto().freelancerUsername()))
                .map(Conversation::dto)
                .toList();
    }

    /** Every conversation with messages, plus those with an assigned freelancer even while empty. */
    private List<ChatThread> threadsOf(User user) {
        Set<Map.Entry<Integer, String>> keys = new LinkedHashSet<>();
        chatMessageRepository
                .findThreadKeys(user)
                .forEach(k -> keys.add(Map.entry(k.getProjectId(), k.getFreelancer())));
        projectRepository
                .findChatProjectsFor(user)
                .forEach(p -> keys.add(Map.entry(p.getId(), p.getFreelancer().getUsername())));
        return keys.stream()
                .flatMap(k -> threads.find(k.getKey(), k.getValue(), user).stream())
                .filter(ChatThread::readable)
                .toList();
    }

    private Conversation row(ChatThread thread, User user) {
        ChatMessage last = chatMessageRepository
                .findFirstByProjectAndFreelancerOrderByTimestampDescIdDesc(thread.project(), thread.freelancer())
                .orElse(null);
        return new Conversation(
                new ConversationDTO(
                        thread.project().getId(),
                        thread.project().getTitle(),
                        thread.project().getProjectStatus(),
                        thread.freelancer().getUsername(),
                        thread.counterpart(user).getUsername(),
                        last == null ? null : last.getContent(),
                        last == null ? null : IsoTime.format(last.getTimestamp()),
                        last == null ? null : last.getSender().getUsername(),
                        unreadCount(thread, user),
                        thread.canSend(),
                        thread.block(),
                        thread.counterpart(user).publicName(),
                        ProfileMapper.avatarUrl(thread.counterpart(user).publicAvatarKey()),
                        last == null ? null : last.getAttachmentName()),
                last);
    }

    /** One message as the API returns it, for live delivery. */
    @Transactional(readOnly = true)
    public Optional<MessageDTO> message(Long messageId) {
        return chatMessageRepository.findById(messageId).map(MessageDTO::from);
    }

    /** Marks the counterpart's messages in one conversation, and the notification about them, as read. */
    @Transactional
    public ReadResult markRead(ChatThread thread, User reader) {
        LocalDateTime now = LocalDateTime.now();
        if (thread.freelancer() == null) {
            return new ReadResult(0, IsoTime.format(now));
        }
        int updated = chatMessageRepository.markRead(thread.project(), thread.freelancer(), reader, now);
        notificationService.markMessageNotificationsRead(
                reader, thread.project().getId(), thread.freelancer().getUsername());
        return new ReadResult(updated, IsoTime.format(now));
    }

    public record ReadResult(int updated, String readAt) {}

    public record StoredAttachment(String key, String name, String contentType) {}

    /**
     * Usernames of everyone the user shares a live chat with: the other side of each assigned project, and of
     * each applicant conversation that is still open.
     */
    @Transactional(readOnly = true)
    public Set<String> counterpartUsernames(User user) {
        Set<String> names = new HashSet<>();
        for (Project p : projectRepository.findChatProjectsFor(user)) {
            User other = Objects.equals(p.getClient().getId(), user.getId()) ? p.getFreelancer() : p.getClient();
            names.add(other.getUsername());
        }
        threadsOf(user).stream()
                .filter(ChatThread::canSend)
                .forEach(t -> names.add(t.counterpart(user).getUsername()));
        return names;
    }

    /** Unread messages the user has in one conversation. */
    @Transactional(readOnly = true)
    public long unreadCount(ChatThread thread, User user) {
        return chatMessageRepository.countByProjectAndFreelancerAndSenderNotAndReadAtIsNull(
                thread.project(), thread.freelancer(), user);
    }

    private record Conversation(ConversationDTO dto, ChatMessage last) {}

    public record MessagePage(List<ChatMessage> messages, long total) {}

    /** A stored message, the conversation it went to, and whether it is the first one there. */
    public record Sent(ChatMessage message, ChatThread thread, boolean first) {}

    private ChatThread requireThread(Integer projectId, String freelancer, User user) {
        return threads.find(projectId, freelancer, user)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, "Not a participant of this conversation"));
    }
}
