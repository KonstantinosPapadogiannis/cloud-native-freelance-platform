package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.MessageDTO;
import dit.hua.gr.backend.dto.MessageRequest;
import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.ChatService;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.service.NotificationService;
import dit.hua.gr.backend.util.IsoTime;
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

    public ChatController(ChatService chatService, NotificationService notificationService,
                          UserService userService) {
        this.chatService = chatService;
        this.notificationService = notificationService;
        this.userService = userService;
    }

    private User currentUser(Authentication authentication) {
        return userService.findUserByUsername(authentication.getName()).orElseThrow(() ->
                new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
    }

    @PreAuthorize("@access.isChatParticipant(#projectId)")
    @GetMapping("/{projectId}/messages")
    public ResponseEntity<List<MessageDTO>> getMessages(
            @PathVariable Integer projectId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        ChatService.MessagePage result = chatService.getMessages(projectId, page, size);
        List<MessageDTO> messageDTOs = result.messages().stream().map(this::convertToDTO).toList();
        return ResponseEntity.ok().header("X-Total-Count", String.valueOf(result.total())).body(messageDTOs);
    }

    @PreAuthorize("@access.isChatParticipant(#projectId)")
    @PostMapping("/{projectId}/send")
    public ResponseEntity<MessageDTO> sendMessage(
            @PathVariable Integer projectId,
            @Valid @RequestBody MessageRequest message,
            Authentication authentication) {
        ChatMessage savedMessage = chatService.saveMessage(projectId, currentUser(authentication), message.getContent());

        // Create notification for the recipient
        Project project = savedMessage.getProject();
        User sender = savedMessage.getSender();
        User recipient = sender.equals(project.getClient()) ? project.getFreelancer() : project.getClient();

        notificationService.notify(
                recipient,
                NotificationType.NEW_MESSAGE,
                Map.of("projectId", String.valueOf(project.getId()), "projectTitle", project.getTitle(),
                        "username", sender.getUsername()));

        return ResponseEntity.ok(convertToDTO(savedMessage));
    }

    private MessageDTO convertToDTO(ChatMessage message) {
        return new MessageDTO(
                message.getId(),
                message.getContent(),
                message.getSender().getUsername(),
                IsoTime.format(message.getTimestamp()));
    }
}