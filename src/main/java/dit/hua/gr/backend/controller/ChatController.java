package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.ConversationDTO;
import dit.hua.gr.backend.dto.MessageDTO;
import dit.hua.gr.backend.dto.MessageRequest;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.ChatRealtime;
import dit.hua.gr.backend.service.ChatService;
import dit.hua.gr.backend.service.ChatThread;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.service.NotificationService;
import jakarta.validation.Valid;
import dit.hua.gr.backend.service.UserService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/chat")
public class ChatController {
    private final ChatService chatService;
    private final NotificationService notificationService;
    private final UserService userService;
    private final ChatRealtime realtime;

    public ChatController(ChatService chatService, NotificationService notificationService,
                          UserService userService, ChatRealtime realtime) {
        this.realtime = realtime;
        this.chatService = chatService;
        this.notificationService = notificationService;
        this.userService = userService;
    }

    private User currentUser(Authentication authentication) {
        return userService.findUserByUsername(authentication.getName()).orElseThrow(() ->
                new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
    }

    @PreAuthorize("@access.canReadChat(#projectId, #freelancer)")
    @GetMapping("/{projectId}/messages")
    public ResponseEntity<List<MessageDTO>> getMessages(
            @PathVariable Integer projectId,
            @RequestParam(required = false) String freelancer,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size,
            Authentication authentication) {
        ChatService.MessagePage result =
                chatService.getMessages(projectId, freelancer, currentUser(authentication), page, size);
        List<MessageDTO> messageDTOs = result.messages().stream().map(MessageDTO::from).toList();
        return ResponseEntity.ok().header("X-Total-Count", String.valueOf(result.total())).body(messageDTOs);
    }

    @PreAuthorize("@access.canReadChat(#projectId, #freelancer)")
    @GetMapping("/{projectId}/conversation")
    public ConversationDTO getConversation(
            @PathVariable Integer projectId,
            @RequestParam(required = false) String freelancer,
            Authentication authentication) {
        return chatService.conversation(projectId, freelancer, currentUser(authentication));
    }

    @PreAuthorize("@access.canWriteChat(#projectId, #freelancer)")
    @PostMapping("/{projectId}/send")
    public ResponseEntity<MessageDTO> sendMessage(
            @PathVariable Integer projectId,
            @RequestParam(required = false) String freelancer,
            @Valid @RequestBody MessageRequest message,
            Authentication authentication) {
        User sender = currentUser(authentication);
        ChatService.Sent sent = chatService.saveMessage(projectId, freelancer, sender, message.getContent());
        ChatThread thread = sent.thread();

        // Create notification for the recipient
        notificationService.notifyNewMessage(
                thread.counterpart(sender),
                projectId,
                Map.of("projectId", String.valueOf(projectId), "projectTitle", thread.project().getTitle(),
                        "freelancer", thread.freelancer().getUsername(), "username", sender.getUsername()));

        MessageDTO dto = MessageDTO.from(sent.message());
        realtime.messageSent(thread, sender, dto, sent.first());
        return ResponseEntity.ok(dto);
    }

    @PreAuthorize("@access.canReadChat(#projectId, #freelancer)")
    @PostMapping("/{projectId}/read")
    public Map<String, Integer> markRead(
            @PathVariable Integer projectId,
            @RequestParam(required = false) String freelancer,
            Authentication authentication) {
        User reader = currentUser(authentication);
        ChatThread thread = chatService.thread(projectId, freelancer, reader).orElseThrow(() ->
                new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, "Not a participant of this conversation"));
        ChatService.ReadResult result = chatService.markRead(thread, reader);
        if (result.updated() > 0) {
            realtime.messagesRead(thread, reader, result.readAt());
        }
        return Map.of("updated", result.updated());
    }
}
