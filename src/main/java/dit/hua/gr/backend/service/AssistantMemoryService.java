package dit.hua.gr.backend.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.dto.AssistantActionDTO;
import dit.hua.gr.backend.dto.AssistantConversationDTO;
import dit.hua.gr.backend.dto.AssistantMessageDTO;
import dit.hua.gr.backend.dto.AssistantNewActionRequest;
import dit.hua.gr.backend.dto.AssistantNewMessageRequest;
import dit.hua.gr.backend.dto.AssistantResultRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.AssistantAction;
import dit.hua.gr.backend.model.AssistantActionStatus;
import dit.hua.gr.backend.model.AssistantConversation;
import dit.hua.gr.backend.model.AssistantMessage;
import dit.hua.gr.backend.model.AssistantMessageKind;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.AssistantActionRepository;
import dit.hua.gr.backend.repository.AssistantConversationRepository;
import dit.hua.gr.backend.repository.AssistantMessageRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Owns the assistant's conversations and actions. Every method is scoped to the calling user. */
@Service
public class AssistantMemoryService {

    private static final int TITLE_LENGTH = 60;
    private static final int MAX_ACTIONS = 100;

    private final AssistantConversationRepository conversations;
    private final AssistantMessageRepository messages;
    private final AssistantActionRepository actions;
    private final ObjectMapper json;
    private final Clock clock;
    private final Duration actionTtl;

    public AssistantMemoryService(
            AssistantConversationRepository conversations,
            AssistantMessageRepository messages,
            AssistantActionRepository actions,
            ObjectMapper json,
            Clock clock,
            @Value("${app.assistant.action-ttl:PT15M}") Duration actionTtl) {
        this.conversations = conversations;
        this.messages = messages;
        this.actions = actions;
        this.json = json;
        this.clock = clock;
        this.actionTtl = actionTtl;
    }

    // ---- conversations ----

    @Transactional(readOnly = true)
    public List<AssistantConversationDTO> list(User user) {
        return conversations.findTop50ByOwnerIdOrderByUpdatedAtDesc(user.getId()).stream()
                .map(c -> new AssistantConversationDTO(c.getId(), c.getTitle(), c.getUpdatedAt(), null, null))
                .toList();
    }

    @Transactional(readOnly = true)
    public AssistantConversationDTO get(User user, UUID id) {
        AssistantConversation c = owned(user, conversations.findById(id).orElse(null));
        Instant now = now();
        return new AssistantConversationDTO(
                c.getId(),
                c.getTitle(),
                c.getUpdatedAt(),
                messages.findByConversationIdOrderBySeq(id).stream()
                        .map(m -> new AssistantMessageDTO(
                                m.getSeq(),
                                m.getKind(),
                                m.getContent(),
                                read(m.getTools()),
                                m.getActionId(),
                                m.getCreatedAt()))
                        .toList(),
                actions.findByConversationIdOrderByCreatedAt(id).stream()
                        .map(a -> toDTO(a, now, false))
                        .toList());
    }

    @Transactional
    public void delete(User user, UUID id) {
        conversations.delete(owned(user, conversations.findById(id).orElse(null)));
    }

    @Transactional
    public UUID create(User user, String title) {
        AssistantConversation c = new AssistantConversation();
        c.setOwner(user);
        c.setTitle(cut(title.strip()));
        c.setCreatedAt(now());
        c.setUpdatedAt(c.getCreatedAt());
        return conversations.save(c).getId();
    }

    /** Appends under a row lock on the conversation, so concurrent appends get distinct seq numbers. */
    @Transactional
    public int addMessage(User user, UUID conversationId, AssistantNewMessageRequest request) {
        AssistantConversation c =
                owned(user, conversations.lockById(conversationId).orElse(null));
        Integer max = messages.maxSeq(conversationId);
        AssistantMessage m = new AssistantMessage();
        m.setConversation(c);
        m.setSeq(max == null ? 1 : max + 1);
        m.setKind(request.kind());
        m.setContent(request.content());
        m.setTools(write(request.tools() == null ? List.of() : request.tools()));
        m.setActionId(request.actionId());
        m.setCreatedAt(now());
        messages.save(m);
        c.setUpdatedAt(m.getCreatedAt());
        return m.getSeq();
    }

    /** Fills in a streamed answer. User messages and action results are immutable. */
    @Transactional
    public void updateMessage(User user, UUID conversationId, int seq, String content, List<?> tools) {
        owned(user, conversations.findById(conversationId).orElse(null));
        AssistantMessage m = messages.findByConversationIdAndSeq(conversationId, seq)
                .orElseThrow(() -> notFound("Message not found"));
        if (m.getKind() != AssistantMessageKind.ASSISTANT) {
            throw new ApiException(
                    HttpStatus.CONFLICT, ErrorCode.ASSISTANT_STATE_CONFLICT, "Only assistant messages can be updated");
        }
        m.setContent(content);
        m.setTools(write(tools == null ? List.of() : tools));
    }

    // ---- actions ----

    /** Newest first. {@code allUsers} is the admin's action log. */
    @Transactional(readOnly = true)
    public List<AssistantActionDTO> actions(User user, Instant since, int limit, boolean allUsers) {
        if (allUsers && user.getRole() != Role.ADMIN) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, "Access denied");
        }
        PageRequest page = PageRequest.of(0, Math.clamp(limit, 1, MAX_ACTIONS));
        Instant after = since == null ? Instant.EPOCH : since;
        Instant now = now();
        return (allUsers
                        ? actions.findByCreatedAtAfterOrderByCreatedAtDesc(after, page)
                        : actions.findByOwnerIdAndCreatedAtAfterOrderByCreatedAtDesc(user.getId(), after, page))
                .stream().map(a -> toDTO(a, now, allUsers)).toList();
    }

    @Transactional
    public AssistantActionDTO propose(User user, AssistantNewActionRequest request) {
        AssistantAction a = new AssistantAction();
        a.setOwner(user);
        a.setConversation(
                owned(user, conversations.findById(request.conversationId()).orElse(null)));
        a.setMessageSeq(request.messageSeq());
        a.setTool(request.tool());
        a.setTitle(request.title());
        a.setParams(write(request.params()));
        a.setDisplay(write(request.display()));
        a.setToolUseId(request.toolUseId());
        a.setStatus(AssistantActionStatus.PENDING);
        a.setCreatedAt(now());
        a.setExpiresAt(a.getCreatedAt().plus(actionTtl));
        return toDTO(actions.save(a), a.getCreatedAt(), false);
    }

    /**
     * Consumes a pending card: approve moves it to EXECUTING, otherwise to CANCELLED. Only one caller
     * can win. An ApiException must not roll back, because a late claim records the card as EXPIRED.
     */
    @Transactional(noRollbackFor = ApiException.class)
    public AssistantActionDTO claim(User user, UUID id, boolean approve) {
        AssistantAction found = actions.findById(id).orElseThrow(() -> notFound("Action not found"));
        if (!Objects.equals(found.getOwner().getId(), user.getId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, "Access denied");
        }
        Instant now = now();
        AssistantActionStatus target = approve ? AssistantActionStatus.EXECUTING : AssistantActionStatus.CANCELLED;
        if (actions.transition(id, user.getId(), AssistantActionStatus.PENDING, target, now) == 0) {
            actions.expire(id, now);
            throw new ApiException(
                    HttpStatus.GONE, ErrorCode.ASSISTANT_ACTION_GONE, "This action can no longer be confirmed");
        }
        return toDTO(actions.findById(id).orElseThrow(), now, false);
    }

    @Transactional
    public AssistantActionDTO finish(User user, UUID id, AssistantResultRequest request) {
        AssistantAction found = actions.findById(id)
                .filter(a -> Objects.equals(a.getOwner().getId(), user.getId()))
                .orElseThrow(() -> notFound("Action not found"));
        AssistantActionStatus target =
                AssistantActionStatus.valueOf(request.status().name());
        String entities = write(request.entities() == null ? List.of() : request.entities());
        if (actions.finish(found.getId(), target, request.summary(), entities) == 0) {
            throw new ApiException(
                    HttpStatus.CONFLICT, ErrorCode.ASSISTANT_STATE_CONFLICT, "The action is not executing");
        }
        return toDTO(actions.findById(id).orElseThrow(), now(), false);
    }

    // ---- helpers ----

    /** Another user's conversation looks exactly like a missing one. */
    private AssistantConversation owned(User user, AssistantConversation c) {
        if (c == null || !Objects.equals(c.getOwner().getId(), user.getId())) {
            throw notFound("Conversation not found");
        }
        return c;
    }

    private static ApiException notFound(String detail) {
        return new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, detail);
    }

    /** Microseconds are what the timestamp columns keep. */
    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MICROS);
    }

    private static String cut(String title) {
        return title.codePointCount(0, title.length()) <= TITLE_LENGTH
                ? title
                : title.substring(0, title.offsetByCodePoints(0, TITLE_LENGTH));
    }

    private AssistantActionDTO toDTO(AssistantAction a, Instant now, boolean withOwner) {
        // The sweep runs once a minute; readers must not see an overdue card as still pending.
        AssistantActionStatus status = a.getStatus() == AssistantActionStatus.PENDING
                        && !a.getExpiresAt().isAfter(now)
                ? AssistantActionStatus.EXPIRED
                : a.getStatus();
        return new AssistantActionDTO(
                a.getId(),
                a.getConversation() == null ? null : a.getConversation().getId(),
                a.getMessageSeq(),
                a.getTool(),
                a.getTitle(),
                read(a.getParams()),
                read(a.getDisplay()),
                status,
                a.getCreatedAt(),
                a.getExpiresAt(),
                a.getDecidedAt(),
                a.getResultSummary(),
                read(a.getResultEntities()),
                withOwner ? a.getOwner().getUsername() : null);
    }

    private String write(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not serialise assistant data", e);
        }
    }

    private JsonNode read(String value) {
        try {
            return json.readTree(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored assistant data is not valid JSON", e);
        }
    }
}
