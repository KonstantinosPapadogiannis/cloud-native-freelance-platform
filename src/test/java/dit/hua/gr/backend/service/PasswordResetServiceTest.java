package dit.hua.gr.backend.service;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ExternalIdentityRepository;
import dit.hua.gr.backend.repository.PasskeyRepository;
import dit.hua.gr.backend.repository.PasswordResetTokenRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.time.Clock;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.core.task.TaskExecutor;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

class PasswordResetServiceTest {

    @Test
    void aFullMailQueueDoesNotChangeTheAnswer() {
        UserRepository users = mock(UserRepository.class);
        User user = new User();
        user.setUsername("known");
        user.setEmail("known@example.test");
        when(users.lockByEmailIgnoreCase(anyString())).thenReturn(Optional.of(user));
        TaskExecutor full = task -> {
            throw new TaskRejectedException("queue is full");
        };
        PasswordResetTokenRepository tokens = mock(PasswordResetTokenRepository.class);
        PasswordResetService service = new PasswordResetService(
                users,
                tokens,
                mock(EmailService.class),
                full,
                new BCryptPasswordEncoder(),
                Clock.systemUTC(),
                mock(ExternalIdentityRepository.class),
                mock(PasskeyRepository.class),
                mock(SecurityNotifier.class),
                mock(AccountLoginThrottle.class));

        assertDoesNotThrow(() -> service.requestReset("known@example.test"));
        verify(tokens).save(any());
    }
}
