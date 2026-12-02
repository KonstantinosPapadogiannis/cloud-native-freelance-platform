package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.model.AssistantAction;
import dit.hua.gr.backend.model.AssistantActionStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.AssistantActionRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class AssistantActionRepositoryIT extends ApiTestBase {

    @Autowired
    AssistantActionRepository actions;

    User owner, other;
    final Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);

    @BeforeEach
    void setUp() {
        actions.deleteAll();
        owner = createUser("assistant-owner", Role.CLIENT, true);
        other = createUser("assistant-other", Role.CLIENT, true);
    }

    private UUID action(AssistantActionStatus status, Instant expiresAt, Instant decidedAt) {
        AssistantAction a = new AssistantAction();
        a.setOwner(owner);
        a.setTool("post_project");
        a.setTitle("Post a project");
        a.setParams("{}");
        a.setDisplay("[]");
        a.setStatus(status);
        a.setCreatedAt(now);
        a.setExpiresAt(expiresAt);
        a.setDecidedAt(decidedAt);
        return actions.save(a).getId();
    }

    private UUID pending(Instant expiresAt) {
        return action(AssistantActionStatus.PENDING, expiresAt, null);
    }

    private AssistantAction reload(UUID id) {
        return actions.findById(id).orElseThrow();
    }

    private int claim(UUID id, User who) {
        return actions.transition(id, who.getId(), AssistantActionStatus.PENDING, AssistantActionStatus.EXECUTING, now);
    }

    @Test
    void transitionWinsOnce() throws Exception {
        UUID id = pending(now.plusSeconds(60));
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<Integer>> results = List.of(1, 2).stream()
                    .map(i -> pool.submit(() -> {
                        start.await();
                        return claim(id, owner);
                    }))
                    .toList();
            start.countDown();
            assertThat(List.of(
                            results.get(0).get(10, TimeUnit.SECONDS),
                            results.get(1).get(10, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(1, 0);
        } finally {
            pool.shutdownNow();
        }
        assertThat(reload(id).getStatus()).isEqualTo(AssistantActionStatus.EXECUTING);
        assertThat(reload(id).getDecidedAt()).isEqualTo(now);
    }

    @Test
    void transitionRefusesOtherOwner() {
        UUID id = pending(now.plusSeconds(60));

        assertThat(claim(id, other)).isZero();
        assertThat(reload(id).getStatus()).isEqualTo(AssistantActionStatus.PENDING);
    }

    @Test
    void transitionRefusesExpired() {
        UUID id = pending(now.minusSeconds(1));

        assertThat(claim(id, owner)).isZero();
        assertThat(reload(id).getStatus()).isEqualTo(AssistantActionStatus.PENDING);
    }

    @Test
    void expireOverdueMarksOnlyPending() {
        UUID overdue = pending(now.minusSeconds(1));
        UUID live = pending(now.plusSeconds(60));
        UUID executing = action(AssistantActionStatus.EXECUTING, now.minusSeconds(1), now.minusSeconds(2));

        assertThat(actions.expireOverdue(now)).isEqualTo(1);

        assertThat(reload(overdue).getStatus()).isEqualTo(AssistantActionStatus.EXPIRED);
        assertThat(reload(overdue).getDecidedAt()).isEqualTo(now);
        assertThat(reload(live).getStatus()).isEqualTo(AssistantActionStatus.PENDING);
        assertThat(reload(executing).getStatus()).isEqualTo(AssistantActionStatus.EXECUTING);
    }

    @Test
    void stuckExecutionsOlderThanCutoffBecomeUnknown() {
        UUID stuck = action(AssistantActionStatus.EXECUTING, now, now.minusSeconds(600));
        UUID fresh = action(AssistantActionStatus.EXECUTING, now, now.minusSeconds(10));
        UUID done = action(AssistantActionStatus.CONFIRMED, now, now.minusSeconds(600));

        assertThat(actions.markStuckUnknown(now.minusSeconds(300), "interrupted"))
                .isEqualTo(1);

        assertThat(reload(stuck).getStatus()).isEqualTo(AssistantActionStatus.UNKNOWN);
        assertThat(reload(stuck).getResultSummary()).isEqualTo("interrupted");
        assertThat(reload(fresh).getStatus()).isEqualTo(AssistantActionStatus.EXECUTING);
        assertThat(reload(done).getStatus()).isEqualTo(AssistantActionStatus.CONFIRMED);
    }
}
