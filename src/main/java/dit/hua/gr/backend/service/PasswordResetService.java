package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.ExternalIdentity;
import dit.hua.gr.backend.model.Passkey;
import dit.hua.gr.backend.model.PasswordResetToken;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.oauth.OAuthProvider;
import dit.hua.gr.backend.repository.ExternalIdentityRepository;
import dit.hua.gr.backend.repository.PasskeyRepository;
import dit.hua.gr.backend.repository.PasswordResetTokenRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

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
    private final PasswordEncoder passwordEncoder;
    private final Clock clock;
    private final ExternalIdentityRepository identities;
    private final PasskeyRepository passkeys;
    private final SecurityNotifier notifier;
    private final AccountLoginThrottle loginThrottle;

    public PasswordResetService(
            UserRepository users,
            PasswordResetTokenRepository tokens,
            EmailService emailService,
            @Qualifier("passwordResetMailExecutor") TaskExecutor mailExecutor,
            PasswordEncoder passwordEncoder,
            Clock clock,
            ExternalIdentityRepository identities,
            PasskeyRepository passkeys,
            SecurityNotifier notifier,
            AccountLoginThrottle loginThrottle) {
        this.users = users;
        this.tokens = tokens;
        this.emailService = emailService;
        this.mailExecutor = mailExecutor;
        this.passwordEncoder = passwordEncoder;
        this.clock = clock;
        this.identities = identities;
        this.passkeys = passkeys;
        this.notifier = notifier;
        this.loginThrottle = loginThrottle;
    }

    /**
     * Issues a link for the account with this email, if there is one and it is under its hourly limit.
     * Never signals which case applied: the caller answers the same either way.
     */
    @Transactional
    public void requestReset(String email) {
        Instant now = clock.instant();
        tokens.deleteByCreatedAtBefore(now.minus(ROW_RETENTION));

        User user = users.lockByEmailIgnoreCase(email.trim()).orElse(null);
        if (user == null
                || tokens.countByUserAndCreatedAtAfter(user, now.minus(REQUEST_WINDOW)) >= MAX_REQUESTS_PER_WINDOW) {
            return;
        }

        // Only the newest link works. The old rows stay, because the hourly limit counts them.
        for (PasswordResetToken old : tokens.findByUserAndUsedAtIsNull(user)) {
            old.markUsed(now);
        }

        String token = PasswordResetTokens.generate();
        tokens.save(new PasswordResetToken(user, PasswordResetTokens.hash(token), now.plus(TOKEN_LIFETIME)));

        String to = user.getEmail();
        String username = user.publicName();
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
                    enqueue(send);
                }
            });
        } else {
            enqueue(send);
        }
    }

    /**
     * Nothing ever showed that whoever created this account owns its email, and now someone who does is setting
     * its first password. The providers it was created with must stop opening it.
     */
    private void dropProviders(User user) {
        List<ExternalIdentity> linked = identities.findByUserIdOrderByCreatedAt(user.getId());
        if (linked.isEmpty()) {
            return;
        }
        identities.deleteAll(linked);
        notifier.providersRemoved(
                user,
                linked.stream().map(i -> OAuthProvider.of(i.getProvider())).toList());
    }

    /** For the same account as above: a passkey added by whoever created it must stop opening it too. */
    private void dropPasskeys(User user) {
        List<Passkey> held = passkeys.findByUserIdOrderByCreatedAt(user.getId());
        passkeys.deleteAll(held);
        held.forEach(passkey -> notifier.passkeyRemoved(user, passkey.getLabel()));
    }

    /** A full queue loses the email, but must not turn into an error that tells the caller the account exists. */
    private void enqueue(Runnable send) {
        try {
            mailExecutor.execute(send);
        } catch (RuntimeException e) {
            log.warn("Password reset email was not queued: {}", e.getClass().getSimpleName());
        }
    }

    /**
     * Sets a new password for the holder of a valid link and ends every older session of the account.
     * Unknown, expired and already used links all fail the same way. The approval state is left alone.
     */
    @Transactional
    public void resetPassword(String token, String newPassword) {
        Instant now = clock.instant();
        // The write lock makes a second request with the same link wait, then find it used.
        PasswordResetToken stored = tokens.findByTokenHash(PasswordResetTokens.hash(token))
                .filter(t -> !t.isUsed() && t.getExpiresAt().isAfter(now))
                .orElseThrow(() -> new ApiException(
                        HttpStatus.BAD_REQUEST,
                        ErrorCode.RESET_TOKEN_INVALID,
                        "The reset link is invalid or has expired"));

        // Locked, so that a provider cannot be added or removed while the account changes.
        User user = users.lockById(stored.getUser().getId()).orElseThrow();
        if (user.getPassword() == null && !user.isEmailVerified()) {
            dropProviders(user);
            dropPasskeys(user);
        }
        user.setPassword(passwordEncoder.encode(newPassword));
        user.setTokenVersion(user.getTokenVersion() + 1);
        users.save(user);
        // The link went to the account's mailbox, so its owner is here: end any wait on password attempts.
        loginThrottle.succeeded(user.getUsername());

        stored.markUsed(now);
        for (PasswordResetToken other : tokens.findByUserAndUsedAtIsNull(user)) {
            other.markUsed(now);
        }
    }
}
