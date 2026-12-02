package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.ClientProfileDTO;
import dit.hua.gr.backend.dto.ClientProfileRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.ClientProfileService;
import dit.hua.gr.backend.service.UserService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** The signed-in client's own profile. */
@RestController
@RequestMapping("/api/me/client-profile")
@PreAuthorize("hasRole('CLIENT')")
public class ClientProfileController {

    private final ClientProfileService service;
    private final UserService userService;

    public ClientProfileController(ClientProfileService service, UserService userService) {
        this.service = service;
        this.userService = userService;
    }

    private User currentUser(Authentication authentication) {
        return userService
                .findUserByUsername(authentication.getName())
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
    }

    @GetMapping
    public ClientProfileDTO profile(Authentication authentication) {
        return service.get(currentUser(authentication));
    }

    @PutMapping
    public ClientProfileDTO update(Authentication authentication, @Valid @RequestBody ClientProfileRequest request) {
        return service.setDisplayName(currentUser(authentication), request.displayName());
    }

    @PostMapping(value = "/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ClientProfileDTO setAvatar(Authentication authentication, @RequestParam("image") MultipartFile image) {
        return service.setAvatar(currentUser(authentication), image);
    }

    @DeleteMapping("/avatar")
    public ClientProfileDTO removeAvatar(Authentication authentication) {
        return service.removeAvatar(currentUser(authentication));
    }
}
