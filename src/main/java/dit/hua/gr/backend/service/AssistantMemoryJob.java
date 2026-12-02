package dit.hua.gr.backend.service;

import dit.hua.gr.backend.repository.AssistantActionRepository;
import dit.hua.gr.backend.repository.AssistantConversationRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Settles confirm cards nobody will decide any more and deletes assistant data past its retention. */
@Component
public class AssistantMemoryJob {

    private static final Logger log = LoggerFactory.getLogger(AssistantMemoryJob.class);
    private static final String INTERRUPTED = "Άγνωστο αποτέλεσμα: η εκτέλεση διακόπηκε.";

    private final AssistantConversationRepository conversations;
    private final AssistantActionRepository actions;
    private final Clock clock;
    private final Duration stuckAfter;
    private final Duration conversationRetention;
    private final Duration actionRetention;

    public AssistantMemoryJob(
            AssistantConversationRepository conversations,
            AssistantActionRepository actions,
            Clock clock,
            @Value("${app.assistant.stuck-after:PT5M}") Duration stuckAfter,
            @Value("${app.assistant.conversation-retention:P90D}") Duration conversationRetention,
            @Value("${app.assistant.action-retention:P365D}") Duration actionRetention) {
        this.conversations = conversations;
        this.actions = actions;
        this.clock = clock;
        this.stuckAfter = stuckAfter;
        this.conversationRetention = conversationRetention;
        this.actionRetention = actionRetention;
    }

    /** An interrupted execution is marked UNKNOWN and never retried: the write may already have happened. */
    @Scheduled(cron = "${app.assistant.sweep-cron:0 * * * * *}")
    public void sweep() {
        Instant now = clock.instant();
        int expired = actions.expireOverdue(now);
        int interrupted = actions.markStuckUnknown(now.minus(stuckAfter), INTERRUPTED);
        if (expired > 0 || interrupted > 0) {
            log.info("Assistant sweep: {} card(s) expired, {} stuck execution(s) marked unknown", expired, interrupted);
        }
    }

    @Scheduled(cron = "${app.assistant.retention-cron:0 30 3 * * *}", zone = "Europe/Athens")
    public void purge() {
        Instant now = clock.instant();
        int removedConversations = conversations.deleteUpdatedBefore(now.minus(conversationRetention));
        int removedActions = actions.deleteCreatedBefore(now.minus(actionRetention));
        if (removedConversations > 0 || removedActions > 0) {
            log.info("Assistant purge: {} conversation(s), {} action(s) deleted", removedConversations, removedActions);
        }
    }
}
