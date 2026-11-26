package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.AssistantConversation;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface AssistantConversationRepository extends JpaRepository<AssistantConversation, UUID> {

    List<AssistantConversation> findTop50ByOwnerIdOrderByUpdatedAtDesc(Integer ownerId);

    /** Row lock held until the transaction ends; serialises seq assignment per conversation. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from AssistantConversation c where c.id = :id")
    Optional<AssistantConversation> lockById(@Param("id") UUID id);

    /** Messages go with the conversation and actions are detached, both by the foreign keys. */
    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("delete from AssistantConversation c where c.updatedAt < :before")
    int deleteUpdatedBefore(@Param("before") Instant before);
}
