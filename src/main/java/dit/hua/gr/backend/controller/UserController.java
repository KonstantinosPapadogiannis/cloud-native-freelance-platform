package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.AdminUserRequest;
import dit.hua.gr.backend.dto.UserDTO;
import dit.hua.gr.backend.dto.UserDetailDTO;
import dit.hua.gr.backend.dto.VerifyRequest;
import dit.hua.gr.backend.service.UserService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/user")
public class UserController {

    private final UserService userService;

    public UserController(UserService userService) {
        this.userService = userService;
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PostMapping
    public ResponseEntity<UserDetailDTO> createUser(@Valid @RequestBody AdminUserRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(UserDetailDTO.from(userService.createUser(request)));
    }

    @PutMapping("/{username}/verify")
    @PreAuthorize("hasRole('ADMIN')")
    public UserDetailDTO verifyFreelancer(
            @PathVariable String username, @Valid @RequestBody VerifyRequest request, Authentication authentication) {
        return UserDetailDTO.from(
                userService.setVerified(username, request.verified(), request.reason(), authentication.getName()));
    }

    @GetMapping("/all")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<UserDTO>> getAllUsers() {
        try {
            List<UserDTO> userDTOs = userService.findAllUsers();
            return ResponseEntity.ok(userDTOs);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public UserDetailDTO getUserById(@PathVariable Integer id) {
        return UserDetailDTO.from(userService.findOrThrow(id));
    }

    @GetMapping("/username/{username}")
    @PreAuthorize("hasRole('ADMIN')")
    public UserDetailDTO getUserByUsername(@PathVariable String username) {
        return UserDetailDTO.from(userService.findByUsernameOrThrow(username));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public UserDetailDTO updateUser(
            @PathVariable Integer id, @Valid @RequestBody AdminUserRequest request, Authentication authentication) {
        return UserDetailDTO.from(userService.updateUser(id, request, authentication.getName()));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> deleteUser(@PathVariable Integer id, Authentication authentication) {
        userService.deleteUserChecked(id, authentication.getName());
        return ResponseEntity.noContent().build();
    }
}
