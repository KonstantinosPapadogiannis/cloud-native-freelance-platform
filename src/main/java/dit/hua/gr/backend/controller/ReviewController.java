package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.ReviewDTO;
import dit.hua.gr.backend.dto.ReviewRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.ReviewService;
import dit.hua.gr.backend.service.UserService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ReviewController {

    private final ReviewService reviewService;
    private final UserService userService;

    public ReviewController(ReviewService reviewService, UserService userService) {
        this.reviewService = reviewService;
        this.userService = userService;
    }

    private User currentUser(Authentication authentication) {
        return userService
                .findUserByUsername(authentication.getName())
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
    }

    /** Only the project's client and its assigned freelancer; the admin is deliberately not a participant. */
    @PostMapping("/projects/{projectId}/reviews")
    @PreAuthorize("@access.isChatParticipant(#projectId)")
    public ResponseEntity<ReviewDTO> create(
            Authentication authentication, @PathVariable Integer projectId, @Valid @RequestBody ReviewRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(reviewService.create(projectId, currentUser(authentication), request));
    }

    @GetMapping("/projects/{projectId}/reviews")
    @PreAuthorize("@access.canViewProject(#projectId)")
    public List<ReviewDTO> forProject(@PathVariable Integer projectId) {
        return reviewService.forProject(projectId);
    }

    @GetMapping("/me/reviews")
    @PreAuthorize("hasAnyRole('CLIENT', 'FREELANCER')")
    public List<ReviewDTO> received(Authentication authentication, @RequestParam(defaultValue = "20") int size) {
        if (size < 1 || size > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "size must be 1 to 100");
        }
        return reviewService.received(currentUser(authentication), PageRequest.of(0, size));
    }
}
