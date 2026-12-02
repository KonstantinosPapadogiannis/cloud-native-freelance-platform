package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.FreelancerDetailDTO;
import dit.hua.gr.backend.dto.PortfolioItemDTO;
import dit.hua.gr.backend.dto.PortfolioRequest;
import dit.hua.gr.backend.dto.ProfileRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.ProfileService;
import dit.hua.gr.backend.service.UserService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

/** The signed-in freelancer's own profile and portfolio. */
@RestController
@RequestMapping("/api/me")
@PreAuthorize("hasRole('FREELANCER')")
public class ProfileController {

    private final ProfileService profileService;
    private final UserService userService;

    public ProfileController(ProfileService profileService, UserService userService) {
        this.profileService = profileService;
        this.userService = userService;
    }

    private User currentUser(Authentication authentication) {
        return userService
                .findUserByUsername(authentication.getName())
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
    }

    @GetMapping("/profile")
    public FreelancerDetailDTO profile(Authentication authentication) {
        return profileService.get(currentUser(authentication));
    }

    @PutMapping("/profile")
    public FreelancerDetailDTO saveProfile(Authentication authentication, @Valid @RequestBody ProfileRequest request) {
        return profileService.upsert(currentUser(authentication), request);
    }

    @PostMapping(value = "/profile/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public FreelancerDetailDTO avatar(Authentication authentication, @RequestParam("image") MultipartFile image) {
        return profileService.setAvatar(currentUser(authentication), image);
    }

    @GetMapping("/portfolio")
    public List<PortfolioItemDTO> portfolio(Authentication authentication) {
        return profileService.items(currentUser(authentication));
    }

    @PostMapping(value = "/portfolio", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<PortfolioItemDTO> addPortfolioItem(
            Authentication authentication,
            @Valid @ModelAttribute PortfolioRequest request,
            @RequestParam(value = "image", required = false) MultipartFile image) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(profileService.addItem(currentUser(authentication), request, image));
    }

    @PutMapping(value = "/portfolio/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public PortfolioItemDTO updatePortfolioItem(
            Authentication authentication,
            @PathVariable Integer id,
            @Valid @ModelAttribute PortfolioRequest request,
            @RequestParam(value = "image", required = false) MultipartFile image) {
        return profileService.updateItem(currentUser(authentication), id, request, image);
    }

    @DeleteMapping("/portfolio/{id}")
    public ResponseEntity<Void> deletePortfolioItem(Authentication authentication, @PathVariable Integer id) {
        profileService.deleteItem(currentUser(authentication), id);
        return ResponseEntity.noContent().build();
    }
}
