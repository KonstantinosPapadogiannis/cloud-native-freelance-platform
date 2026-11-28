package dit.hua.gr.backend.service;

import dit.hua.gr.backend.model.PasswordResetToken;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.PasswordResetTokenRepository;
import dit.hua.gr.backend.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

@Service
public class PasswordResetService {

    private static final Logger log = LoggerFactory.getLogger(PasswordResetService.class);

    static final Duration TOKEN_LIFETIME = Duration.ofMinutes(30);
    static final Duration REQUEST_WINDOW = Duration.ofHours(1);
    static final int MAX_REQUESTS_PER_WINDOW = 3;
    static final Duration ROW_RETENTION = Duration.ofHours(24);

    private final UserRepository users;
    private final PasswordResetTokenRepository tokens;
    private final EmailService emailService;
    private final TaskExecutor mailExecutor;
    private final Clock clock;

    public PasswordResetService(UserRepository users, PasswordResetTokenRepository tokens,
                                EmailService emailService,
                                @Qualifier("passwordResetMailExecutor") TaskExecutor mailExecutor, Clock clock) {
        this.users = users;
        this.tokens = tokens;
        this.emailService = emailService;
        this.mailExecutor = mailExecutor;
        this.clock = clock;
    }

    /**
     * Issues a link for the account with this email, if there is one and it is under its hourly limit.
     * Never signals which case applied: the caller answers the same either way.
     */
    @Transactional
    public void requestReset(String email) {
        Instant now = clock.instant();
        tokens.deleteByCreatedAtBefore(now.minus(ROW_RETENTION));

        User user = users.findByEmailIgnoreCase(email.trim()).orElse(null);
        if (user == null || tokens.countByUserAndCreatedAtAfter(user, now.minus(REQUEST_WINDOW)) >= MAX_REQUESTS_PER_WINDOW) {
            return;
        }

        // Only the newest link works. The old rows stay, because the hourly limit counts them.
        for (PasswordResetToken old : tokens.findByUserAndUsedAtIsNull(user)) {
            old.markUsed(now);
        }

        String token = PasswordResetTokens.generate();
        tokens.save(new PasswordResetToken(user, PasswordResetTokens.hash(token), now.plus(TOKEN_LIFETIME)));

        String to = user.getEmail();
        String username = user.getUsername();
        Runnable send = () -> {
            try {
                emailService.sendPasswordResetEmail(to, username, token);
            } catch (RuntimeException e) {
                log.warn("Password reset email was not sent: {}", e.getClass().getSimpleName());
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    mailExecutor.execute(send);
                }
            });
        } else {
            mailExecutor.execute(send);
        }
    }
}
