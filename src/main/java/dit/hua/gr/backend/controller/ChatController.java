package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.ConversationDTO;
import dit.hua.gr.backend.dto.MessageDTO;
import dit.hua.gr.backend.dto.MessageRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.ChatRealtime;
import dit.hua.gr.backend.service.ChatService;
import dit.hua.gr.backend.service.RequestRateLimiter;
import dit.hua.gr.backend.service.ChatThread;
import dit.hua.gr.backend.service.MinioService;
import dit.hua.gr.backend.service.UserService;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/chat")
public class ChatController {
    private final ChatService chatService;
    private final UserService userService;
    private final ChatRealtime realtime;

    private final MinioService minio;
    private final RequestRateLimiter sendLimiter;

    public ChatController(
            ChatService chatService,
            UserService userService,
            ChatRealtime realtime,
            MinioService minio,
            @Qualifier("chatSendLimiter") RequestRateLimiter sendLimiter) {
        this.minio = minio;
        this.sendLimiter = sendLimiter;
        this.realtime = realtime;
        this.chatService = chatService;
        this.userService = userService;
    }

    private User currentUser(Authentication authentication) {
        return userService
                .findUserByUsername(authentication.getName())
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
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
        List<MessageDTO> messageDTOs =
                result.messages().stream().map(MessageDTO::from).toList();
        return ResponseEntity.ok()
                .header("X-Total-Count", String.valueOf(result.total()))
                .body(messageDTOs);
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
        return send(projectId, freelancer, authentication, message.getContent(), null);
    }

    @PreAuthorize("@access.canWriteChat(#projectId, #freelancer)")
    @PostMapping(value = "/{projectId}/send", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<MessageDTO> sendAttachment(
            @PathVariable Integer projectId,
            @RequestParam(required = false) String freelancer,
            @RequestParam("file") MultipartFile file,
            @RequestParam(required = false) String content,
            Authentication authentication) {
        // Browsers send the line breaks of a multipart field as CRLF.
        String caption = content == null ? "" : content.replace("\r\n", "\n");
        if (caption.length() > 2000) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "content must be at most 2000 characters");
        }
        return send(projectId, freelancer, authentication, caption.strip(), file);
    }

    private ResponseEntity<MessageDTO> send(
            Integer projectId, String freelancer, Authentication authentication, String content, MultipartFile file) {
        User sender = currentUser(authentication);
        if (!sendLimiter.tryAcquire("user:" + sender.getId())) {
            throw new ApiException(
                    HttpStatus.TOO_MANY_REQUESTS, ErrorCode.TOO_MANY_REQUESTS, "Too many messages, wait a moment");
        }
        ChatService.Sent sent = chatService.saveMessage(projectId, freelancer, sender, content, file);
        ChatThread thread = sent.thread();
        MessageDTO dto = MessageDTO.from(sent.message());
        realtime.messageSent(thread, sender, dto, sent.first());
        return ResponseEntity.ok(dto);
    }

    @PreAuthorize("@access.canReadChat(#projectId, #freelancer)")
    @GetMapping("/{projectId}/attachments/{messageId}")
    public ResponseEntity<Resource> getAttachment(
            @PathVariable Integer projectId,
            @PathVariable Long messageId,
            @RequestParam(required = false) String freelancer,
            Authentication authentication) {
        return download(minio, chatService.attachment(projectId, freelancer, currentUser(authentication), messageId));
    }

    /** Always a download, never rendered by the browser from our origin. */
    static ResponseEntity<Resource> download(MinioService minio, ChatService.StoredAttachment file) {
        // Opened last, so nothing can fail between here and the response and leak the stream.
        InputStreamResource body = new InputStreamResource(minio.getFile(file.key()));
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(file.contentType()))
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment()
                                .filename(file.name(), StandardCharsets.UTF_8)
                                .build()
                                .toString())
                .body(body);
    }

    @PreAuthorize("@access.canReadChat(#projectId, #freelancer)")
    @PostMapping("/{projectId}/read")
    public Map<String, Integer> markRead(
            @PathVariable Integer projectId,
            @RequestParam(required = false) String freelancer,
            Authentication authentication) {
        User reader = currentUser(authentication);
        ChatThread thread = chatService
                .thread(projectId, freelancer, reader)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, "Not a participant of this conversation"));
        ChatService.ReadResult result = chatService.markRead(thread, reader);
        if (result.updated() > 0) {
            realtime.messagesRead(thread, reader, result.readAt());
        }
        return Map.of("updated", result.updated());
    }
}
