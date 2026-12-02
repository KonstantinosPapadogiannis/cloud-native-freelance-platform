package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.model.AssistantAction;
import dit.hua.gr.backend.model.AssistantActionStatus;
import dit.hua.gr.backend.model.AssistantConversation;
import dit.hua.gr.backend.model.AssistantMessage;
import dit.hua.gr.backend.model.AssistantMessageKind;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.AssistantActionRepository;
import dit.hua.gr.backend.repository.AssistantConversationRepository;
import dit.hua.gr.backend.repository.AssistantMessageRepository;
import dit.hua.gr.backend.service.AssistantMemoryJob;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class AssistantMemoryJobIT extends ApiTestBase {

    @Autowired
    AssistantMemoryJob job;

    @Autowired
    AssistantActionRepository actions;

    @Autowired
    AssistantConversationRepository conversations;

    @Autowired
    AssistantMessageRepository messages;

    User owner;

    @BeforeEach
    void setUp() {
        actions.deleteAll();
        conversations.deleteAll();
        owner = createUser("job-owner", Role.CLIENT, true);
    }

    private static Instant ago(Duration age) {
        return Instant.now().minus(age);
    }

    private AssistantConversation conversation(Instant updatedAt) {
        AssistantConversation c = new AssistantConversation();
        c.setOwner(owner);
        c.setTitle("t");
        c.setCreatedAt(updatedAt);
        c.setUpdatedAt(updatedAt);
        return conversations.save(c);
    }

    private UUID action(
            AssistantActionStatus status,
            Instant createdAt,
            Instant expiresAt,
            Instant decidedAt,
            AssistantConversation conversation) {
        AssistantAction a = new AssistantAction();
        a.setOwner(owner);
        a.setConversation(conversation);
        a.setTool("post_project");
        a.setTitle("t");
        a.setParams("{}");
        a.setDisplay("[]");
        a.setStatus(status);
        a.setCreatedAt(createdAt);
        a.setExpiresAt(expiresAt);
        a.setDecidedAt(decidedAt);
        return actions.save(a).getId();
    }

    private AssistantAction reload(UUID id) {
        return actions.findById(id).orElseThrow();
    }

    @Test
    void sweepExpiresPendingAndFailsStuck() {
        Instant created = ago(Duration.ofHours(1));
        UUID overdue = action(AssistantActionStatus.PENDING, created, ago(Duration.ofSeconds(1)), null, null);
        UUID live = action(AssistantActionStatus.PENDING, created, Instant.now().plusSeconds(600), null, null);
        UUID stuck = action(AssistantActionStatus.EXECUTING, created, created, ago(Duration.ofMinutes(6)), null);
        UUID running = action(AssistantActionStatus.EXECUTING, created, created, ago(Duration.ofMinutes(4)), null);

        job.sweep();

        assertThat(reload(overdue).getStatus()).isEqualTo(AssistantActionStatus.EXPIRED);
        assertThat(reload(live).getStatus()).isEqualTo(AssistantActionStatus.PENDING);
        assertThat(reload(stuck).getStatus()).isEqualTo(AssistantActionStatus.UNKNOWN);
        assertThat(reload(stuck).getResultSummary()).isEqualTo("Άγνωστο αποτέλεσμα: η εκτέλεση διακόπηκε.");
        assertThat(reload(running).getStatus()).isEqualTo(AssistantActionStatus.EXECUTING);
    }

    @Test
    void purgeRemovesOldConversationsOnly() {
        AssistantConversation old = conversation(ago(Duration.ofDays(91)));
        AssistantConversation recent = conversation(ago(Duration.ofDays(89)));
        AssistantMessage m = new AssistantMessage();
        m.setConversation(old);
        m.setSeq(1);
        m.setKind(AssistantMessageKind.USER);
        m.setCreatedAt(old.getUpdatedAt());
        messages.save(m);
        UUID kept = action(AssistantActionStatus.CONFIRMED, old.getCreatedAt(), old.getCreatedAt(), null, old);

        job.purge();

        assertThat(conversations.existsById(old.getId())).isFalse();
        assertThat(conversations.existsById(recent.getId())).isTrue();
        assertThat(messages.findByConversationIdOrderBySeq(old.getId())).isEmpty();
        // The action log outlives its conversation.
        assertThat(actions.existsById(kept)).isTrue();
    }

    @Test
    void purgeRemovesOldActions() {
        Instant old = ago(Duration.ofDays(366));
        Instant recent = ago(Duration.ofDays(364));
        UUID gone = action(AssistantActionStatus.CONFIRMED, old, old, null, null);
        UUID kept = action(AssistantActionStatus.CONFIRMED, recent, recent, null, null);

        job.purge();

        assertThat(actions.existsById(gone)).isFalse();
        assertThat(actions.existsById(kept)).isTrue();
    }
}
