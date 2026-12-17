package dit.hua.gr.backend.service;

import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Emails a recipient once per conversation about messages left unread for longer than the delay, and not again
 * until what that email announced has been read. The email never holds the message or a file name.
 *
 * <p>A message counts as announced only once the send succeeded. Until then the attempt holds it for a limited time,
 * so a run that dies part way is repeated: at worst a second email, never a lost one.
 */
@Component
public class UnreadMessageEmailJob {

    private static final Logger log = LoggerFactory.getLogger(UnreadMessageEmailJob.class);

    /** Far longer than a send may take with the SMTP timeouts. */
    private static final Duration ATTEMPT_EXPIRY = Duration.ofMinutes(5);

    /** The waits after each failed send; the failure after the last one gives up, some nine hours in. */
    private static final List<Duration> RETRY_PAUSES = List.of(
            Duration.ofMinutes(2),
            Duration.ofMinutes(10),
            Duration.ofMinutes(30),
            Duration.ofHours(2),
            Duration.ofHours(6));

    private final ChatMessageRepository messages;
    private final EmailService emails;
    private final ProfileMapper names;
    private final TransactionTemplate transaction;
    private final Clock clock;
    private final Duration delay;

    public UnreadMessageEmailJob(
            ChatMessageRepository messages,
            EmailService emails,
            ProfileMapper names,
            TransactionTemplate transaction,
            Clock clock,
            @Value("${app.chat.unread-email-delay:PT15M}") Duration delay) {
        this.messages = messages;
        this.emails = emails;
        this.names = names;
        this.transaction = transaction;
        this.clock = clock;
        this.delay = delay;
    }

    private record Conversation(Integer projectId, Integer freelancerId, Integer recipientId) {}

    @Scheduled(cron = "${app.chat.unread-email-cron:30 * * * * *}")
    public void sendDue() {
        LocalDateTime cutoff = now().minus(delay);
        Map<Conversation, List<ChatMessage>> due = messages.findDueForEmail(cutoff).stream()
                .collect(Collectors.groupingBy(
                        m -> new Conversation(
                                m.getProject().getId(),
                                m.getFreelancer().getId(),
                                recipient(m).getId()),
                        LinkedHashMap::new,
                        Collectors.toList()));
        due.values().forEach(batch -> {
            try {
                notifyAbout(batch);
            } catch (RuntimeException e) {
                // The other conversations still go out; this batch is retried once nothing holds it.
                log.warn(
                        "Could not email about unread messages: {}",
                        e.getClass().getSimpleName());
            }
        });
    }

    private void notifyAbout(List<ChatMessage> batch) {
        ChatMessage first = batch.get(0);
        Project project = first.getProject();
        User freelancer = first.getFreelancer();
        User recipient = recipient(first);
        boolean wanted = recipient.isVerified() && recipient.isChatEmailEnabled();
        List<Long> ids = batch.stream().map(ChatMessage::getId).toList();

        // Claiming before sending: of two instances, only the one that gets every message sends.
        boolean send = Boolean.TRUE.equals(transaction.execute(status -> {
            LocalDateTime now = now();
            if (messages.isEmailHeld(project, freelancer, recipient, now)) {
                return false;
            }
            if (!wanted || messages.hasUnreadAnnounced(project, freelancer, recipient)) {
                messages.markEmailHandled(ids, now, false);
                return false;
            }
            if (messages.claimForEmail(ids, now, now.plus(ATTEMPT_EXPIRY)) != ids.size()) {
                status.setRollbackOnly();
                return false;
            }
            return true;
        }));
        if (!send) {
            return;
        }
        boolean delivered = false;
        try {
            delivered = email(first, recipient);
        } catch (RuntimeException e) {
            log.warn("Could not send an unread message email: {}", e.getClass().getSimpleName());
        }
        if (delivered) {
            transaction.executeWithoutResult(status -> messages.markEmailHandled(ids, now(), true));
            return;
        }
        int failures =
                batch.stream().mapToInt(ChatMessage::getEmailAttempts).max().orElse(0) + 1;
        Duration pause = RETRY_PAUSES.get(Math.min(failures, RETRY_PAUSES.size()) - 1);
        transaction.executeWithoutResult(status -> {
            messages.recordFailedEmail(ids, now().plus(pause));
            messages.giveUpEmail(ids, RETRY_PAUSES.size() + 1, now());
        });
    }

    private boolean email(ChatMessage first, User recipient) {
        Project project = first.getProject();
        User freelancer = first.getFreelancer();
        String side = recipient.getId().equals(freelancer.getId()) ? "freelancer" : "client";
        String path = "/" + side + "/messages?project=" + project.getId() + "&freelancer="
                + URLEncoder.encode(freelancer.getUsername(), StandardCharsets.UTF_8);
        return emails.sendUnreadMessageEmail(
                recipient.getEmail(),
                recipient.getUsername(),
                names.displayName(first.getSender()),
                project.getTitle(),
                path);
    }

    // Messages are stamped in the server's zone.
    private LocalDateTime now() {
        return LocalDateTime.ofInstant(clock.instant(), ZoneId.systemDefault());
    }

    private static User recipient(ChatMessage m) {
        return m.getSender().getId().equals(m.getFreelancer().getId())
                ? m.getProject().getClient()
                : m.getFreelancer();
    }
}
