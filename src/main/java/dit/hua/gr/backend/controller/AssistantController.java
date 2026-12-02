package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.config.AssistantKeyGuard;
import dit.hua.gr.backend.dto.AssistantActionDTO;
import dit.hua.gr.backend.dto.AssistantClaimRequest;
import dit.hua.gr.backend.dto.AssistantConversationDTO;
import dit.hua.gr.backend.dto.AssistantNewActionRequest;
import dit.hua.gr.backend.dto.AssistantNewConversationRequest;
import dit.hua.gr.backend.dto.AssistantNewMessageRequest;
import dit.hua.gr.backend.dto.AssistantResultRequest;
import dit.hua.gr.backend.dto.AssistantUpdateMessageRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.AssistantMemoryService;
import dit.hua.gr.backend.service.UserService;
import jakarta.validation.Valid;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

/**
 * The assistant's memory. The browser may list, read and delete with its JWT; every endpoint that writes
 * messages or actions also needs the assistant service key.
 */
@RestController
@RequestMapping("/api/assistant")
public class AssistantController {

    private final AssistantMemoryService memory;
    private final AssistantKeyGuard keyGuard;
    private final UserService userService;

    public AssistantController(AssistantMemoryService memory, AssistantKeyGuard keyGuard, UserService userService) {
        this.memory = memory;
        this.keyGuard = keyGuard;
        this.userService = userService;
    }

    @GetMapping("/conversations")
    public List<AssistantConversationDTO> conversations(Authentication auth) {
        return memory.list(currentUser(auth));
    }

    @GetMapping("/conversations/{id}")
    public AssistantConversationDTO conversation(@PathVariable UUID id, Authentication auth) {
        return memory.get(currentUser(auth), id);
    }

    @DeleteMapping("/conversations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id, Authentication auth) {
        memory.delete(currentUser(auth), id);
    }

    @GetMapping("/actions")
    public List<AssistantActionDTO> actions(
            @RequestParam(required = false) Instant since,
            @RequestParam(defaultValue = "20") int limit,
            @RequestParam(defaultValue = "false") boolean all,
            Authentication auth) {
        return memory.actions(currentUser(auth), since, limit, all);
    }

    @PostMapping("/conversations")
    public Map<String, UUID> create(
            @RequestHeader(name = AssistantKeyGuard.HEADER, required = false) String key,
            @Valid @RequestBody AssistantNewConversationRequest request,
            Authentication auth) {
        keyGuard.require(key);
        return Map.of("id", memory.create(currentUser(auth), request.title()));
    }

    @PostMapping("/conversations/{id}/messages")
    public Map<String, Integer> addMessage(
            @RequestHeader(name = AssistantKeyGuard.HEADER, required = false) String key,
            @PathVariable UUID id,
            @Valid @RequestBody AssistantNewMessageRequest request,
            Authentication auth) {
        keyGuard.require(key);
        return Map.of("seq", memory.addMessage(currentUser(auth), id, request));
    }

    @PutMapping("/conversations/{id}/messages/{seq}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateMessage(
            @RequestHeader(name = AssistantKeyGuard.HEADER, required = false) String key,
            @PathVariable UUID id,
            @PathVariable int seq,
            @Valid @RequestBody AssistantUpdateMessageRequest request,
            Authentication auth) {
        keyGuard.require(key);
        memory.updateMessage(currentUser(auth), id, seq, request.content(), request.tools());
    }

    @PostMapping("/actions")
    public AssistantActionDTO propose(
            @RequestHeader(name = AssistantKeyGuard.HEADER, required = false) String key,
            @Valid @RequestBody AssistantNewActionRequest request,
            Authentication auth) {
        keyGuard.require(key);
        return memory.propose(currentUser(auth), request);
    }

    @PostMapping("/actions/{id}/claim")
    public AssistantActionDTO claim(
            @RequestHeader(name = AssistantKeyGuard.HEADER, required = false) String key,
            @PathVariable UUID id,
            @Valid @RequestBody AssistantClaimRequest request,
            Authentication auth) {
        keyGuard.require(key);
        return memory.claim(currentUser(auth), id, request.approve());
    }

    @PostMapping("/actions/{id}/result")
    public AssistantActionDTO result(
            @RequestHeader(name = AssistantKeyGuard.HEADER, required = false) String key,
            @PathVariable UUID id,
            @Valid @RequestBody AssistantResultRequest request,
            Authentication auth) {
        keyGuard.require(key);
        return memory.finish(currentUser(auth), id, request);
    }

    private User currentUser(Authentication auth) {
        return userService
                .findUserByUsername(auth.getName())
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
    }
}
