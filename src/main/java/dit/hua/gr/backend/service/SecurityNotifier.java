package dit.hua.gr.backend.service;

import dit.hua.gr.backend.config.MailSettings;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.oauth.OAuthProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;
import java.util.stream.Collectors;

/**
 * Emails about changes to how an account signs in. They leave only once the change is committed, on their own
 * thread, and a mail failure never undoes or fails the change.
 */
@Service
public class SecurityNotifier {

    private static final Logger log = LoggerFactory.getLogger(SecurityNotifier.class);

    private final EmailService emails;
    private final MailSettings settings;
    private final TaskExecutor executor;

    public SecurityNotifier(EmailService emails, MailSettings settings,
                            @Qualifier("securityMailExecutor") TaskExecutor executor) {
        this.emails = emails;
        this.settings = settings;
        this.executor = executor;
    }

    public void providerAdded(User user, OAuthProvider provider) {
        send(user.getEmail(), EmailTemplates.providerAdded(user.getUsername(), provider.displayName(),
                securityUrl(), resetUrl()));
    }

    public void providersRemoved(User user, List<OAuthProvider> providers) {
        String names = providers.stream().map(OAuthProvider::displayName).collect(Collectors.joining(", "));
        send(user.getEmail(), EmailTemplates.providersRemoved(user.getUsername(), names, securityUrl(), resetUrl()));
    }

    public void passkeyAdded(User user, String name) {
        send(user.getEmail(), EmailTemplates.passkeyAdded(user.getUsername(), name, securityUrl(), resetUrl()));
    }

    public void passkeyRemoved(User user, String name) {
        send(user.getEmail(), EmailTemplates.passkeyRemoved(user.getUsername(), name, securityUrl(), resetUrl()));
    }

    private String securityUrl() {
        return settings.link("/account/security");
    }

    private String resetUrl() {
        return settings.link("/forgot-password");
    }

    private void send(String to, EmailTemplates.Email email) {
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                try {
                    executor.execute(() -> emails.sendSecurityNotice(to, email));
                } catch (RuntimeException e) {
                    log.warn("Failed to queue security notice: {}", e.getClass().getSimpleName());
                }
            }
        });
    }
}
