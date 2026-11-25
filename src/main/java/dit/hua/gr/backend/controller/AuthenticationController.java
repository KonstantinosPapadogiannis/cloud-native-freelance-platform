package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.LoginRequest;
import dit.hua.gr.backend.dto.RegisterRequest;
import dit.hua.gr.backend.dto.RegisterResponse;
import dit.hua.gr.backend.model.AuthenticationResponse;
import dit.hua.gr.backend.service.AuthenticationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RequestMapping;

@RestController
@RequestMapping("/api")
public class AuthenticationController {

    private  final AuthenticationService authservice;

    public AuthenticationController(AuthenticationService authservice) {
        this.authservice = authservice;
    }

    @PostMapping("/register")
    public ResponseEntity<RegisterResponse> register(@Valid @RequestBody RegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(authservice.register(request));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthenticationResponse> Login(
            @Valid @RequestBody LoginRequest request
    ){
        return ResponseEntity.ok(authservice.authenticate(request));
    }



}
