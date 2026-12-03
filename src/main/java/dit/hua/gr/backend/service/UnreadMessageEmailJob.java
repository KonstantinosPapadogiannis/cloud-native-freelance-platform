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
 */
@Component
public class UnreadMessageEmailJob {

    private static final Logger log = LoggerFactory.getLogger(UnreadMessageEmailJob.class);

    private static final int MAX_ATTEMPTS = 3;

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
        // Messages are stamped in the server's zone.
        LocalDateTime cutoff =
                LocalDateTime.ofInstant(clock.instant(), ZoneId.systemDefault()).minus(delay);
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
                // The other conversations still go out; an unclaimed batch is retried on the next run.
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

        // Claiming before sending: of two instances, only the one whose update changes rows sends.
        boolean send = Boolean.TRUE.equals(transaction.execute(status -> {
            boolean announced = messages.hasUnreadAnnounced(project, freelancer, recipient);
            int claimed = messages.claimForEmail(
                    ids, LocalDateTime.ofInstant(clock.instant(), ZoneId.systemDefault()), wanted && !announced);
            return claimed > 0 && wanted && !announced;
        }));
        if (!send) {
            return;
        }
        String side = recipient.getId().equals(freelancer.getId()) ? "freelancer" : "client";
        String path = "/" + side + "/messages?project=" + project.getId() + "&freelancer="
                + URLEncoder.encode(freelancer.getUsername(), StandardCharsets.UTF_8);
        boolean delivered = emails.sendUnreadMessageEmail(
                recipient.getEmail(),
                recipient.getUsername(),
                names.displayName(first.getSender()),
                project.getTitle(),
                path);
        if (!delivered) {
            transaction.executeWithoutResult(status -> {
                messages.recordFailedEmail(ids);
                messages.releaseForRetry(ids, MAX_ATTEMPTS);
            });
        }
    }

    private static User recipient(ChatMessage m) {
        return m.getSender().getId().equals(m.getFreelancer().getId())
                ? m.getProject().getClient()
                : m.getFreelancer();
    }
}
