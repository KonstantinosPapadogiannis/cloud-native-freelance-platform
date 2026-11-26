package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.AssistantAction;
import dit.hua.gr.backend.model.AssistantActionStatus;
import java.time.Instant;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface AssistantActionRepository extends JpaRepository<AssistantAction, UUID> {

    /**
     * Moves one action between states in a single conditional UPDATE, so only one of several
     * concurrent callers wins. Returns 0 for another owner, another status or an expired card.
     */
    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update AssistantAction a set a.status = :to, a.decidedAt = :now
            where a.id = :id and a.owner.id = :ownerId and a.status = :from and a.expiresAt > :now""")
    int transition(@Param("id") UUID id, @Param("ownerId") Integer ownerId,
            @Param("from") AssistantActionStatus from, @Param("to") AssistantActionStatus to,
            @Param("now") Instant now);

    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update AssistantAction a
            set a.status = dit.hua.gr.backend.model.AssistantActionStatus.EXPIRED, a.decidedAt = :now
            where a.status = dit.hua.gr.backend.model.AssistantActionStatus.PENDING and a.expiresAt <= :now""")
    int expireOverdue(@Param("now") Instant now);

    /** For EXECUTING rows {@code decidedAt} is the claim time. */
    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update AssistantAction a
            set a.status = dit.hua.gr.backend.model.AssistantActionStatus.FAILED, a.resultSummary = :summary
            where a.status = dit.hua.gr.backend.model.AssistantActionStatus.EXECUTING and a.decidedAt < :before""")
    int failStuck(@Param("before") Instant before, @Param("summary") String summary);

    Page<AssistantAction> findByOwnerIdAndCreatedAtAfterOrderByCreatedAtDesc(
            Integer ownerId, Instant after, Pageable page);
}
