package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.User;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface ChatMessageRepository extends JpaRepository<ChatMessage, Long> {
    Optional<ChatMessage> findFirstByProjectAndFreelancerOrderByTimestampDescIdDesc(Project project, User freelancer);

    Page<ChatMessage> findByProjectAndFreelancer(Project project, User freelancer, Pageable pageable);

    boolean existsByProject(Project project);

    boolean existsByProjectAndFreelancer(Project project, User freelancer);

    long countByProjectAndFreelancerAndSenderNotAndReadAtIsNull(Project project, User freelancer, User reader);

    /** Marks every message of one conversation the reader has not sent as read. Returns how many changed. */
    @Modifying
    @Query("UPDATE ChatMessage m SET m.readAt = :now WHERE m.project = :project AND m.freelancer = :freelancer "
            + "AND m.sender <> :reader AND m.readAt IS NULL")
    int markRead(
            @Param("project") Project project,
            @Param("freelancer") User freelancer,
            @Param("reader") User reader,
            @Param("now") LocalDateTime now);

    /** The conversations with at least one message in which the user takes part, on either side. */
    @Query("SELECT DISTINCT m.project.id AS projectId, m.freelancer.username AS freelancer FROM ChatMessage m "
            + "WHERE m.project.client = :user OR m.freelancer = :user")
    List<ThreadKey> findThreadKeys(@Param("user") User user);

    interface ThreadKey {
        Integer getProjectId();

        String getFreelancer();
    }

    Optional<ChatMessage> findByIdAndProjectAndFreelancer(Long id, Project project, User freelancer);
}
