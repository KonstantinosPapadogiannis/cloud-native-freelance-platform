package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Optional;



@Repository
public interface ChatMessageRepository extends JpaRepository<ChatMessage, Long> {
    Optional<ChatMessage> findFirstByProjectOrderByTimestampDescIdDesc(Project project);

    Page<ChatMessage> findByProject(Project project, Pageable pageable);

    boolean existsByProject(Project project);

    long countByProjectAndSenderNotAndReadAtIsNull(Project project, User reader);

    /** Marks every message the reader has not sent yet as read. Returns how many changed. */
    @Modifying
    @Query("UPDATE ChatMessage m SET m.readAt = :now WHERE m.project = :project AND m.sender <> :reader AND m.readAt IS NULL")
    int markRead(@Param("project") Project project, @Param("reader") User reader, @Param("now") LocalDateTime now);
}
