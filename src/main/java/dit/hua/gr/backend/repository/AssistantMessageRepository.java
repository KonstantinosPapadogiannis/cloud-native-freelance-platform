package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.AssistantMessage;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AssistantMessageRepository extends JpaRepository<AssistantMessage, Long> {

    List<AssistantMessage> findByConversationIdOrderBySeq(UUID conversationId);

    Optional<AssistantMessage> findByConversationIdAndSeq(UUID conversationId, int seq);

    /** Highest seq of the conversation, or null while it has no messages. */
    @Query("select max(m.seq) from AssistantMessage m where m.conversation.id = :id")
    Integer maxSeq(@Param("id") UUID conversationId);
}
