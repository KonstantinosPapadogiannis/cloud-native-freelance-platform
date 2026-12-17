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

    /** Unread messages old enough to be emailed about and not yet dealt with. */
    @Query("SELECT m FROM ChatMessage m JOIN FETCH m.project p JOIN FETCH p.client JOIN FETCH m.freelancer "
            + "JOIN FETCH m.sender WHERE m.emailHandledAt IS NULL AND m.readAt IS NULL "
            + "AND m.timestamp <= :cutoff ORDER BY m.id")
    List<ChatMessage> findDueForEmail(@Param("cutoff") LocalDateTime cutoff);

    /** Whether the recipient still has an unread message of this conversation that an email announced. */
    @Query("SELECT COUNT(m) > 0 FROM ChatMessage m WHERE m.project = :project AND m.freelancer = :freelancer "
            + "AND m.sender <> :recipient AND m.readAt IS NULL AND m.emailSent = true")
    boolean hasUnreadAnnounced(
            @Param("project") Project project,
            @Param("freelancer") User freelancer,
            @Param("recipient") User recipient);

    /** Whether an email of this conversation is being sent, or waits to be tried again. */
    @Query("SELECT COUNT(m) > 0 FROM ChatMessage m WHERE m.project = :project AND m.freelancer = :freelancer "
            + "AND m.sender <> :recipient AND m.readAt IS NULL AND m.emailHandledAt IS NULL "
            + "AND m.emailNextAttemptAt > :now")
    boolean isEmailHeld(
            @Param("project") Project project,
            @Param("freelancer") User freelancer,
            @Param("recipient") User recipient,
            @Param("now") LocalDateTime now);

    /** Holds the messages for one attempt. Returns how many this call got; another instance's are not counted. */
    @Modifying
    @Query("UPDATE ChatMessage m SET m.emailNextAttemptAt = :until WHERE m.id IN :ids AND m.emailHandledAt IS NULL "
            + "AND (m.emailNextAttemptAt IS NULL OR m.emailNextAttemptAt <= :now)")
    int claimForEmail(
            @Param("ids") List<Long> ids, @Param("now") LocalDateTime now, @Param("until") LocalDateTime until);

    /** The job is done with these messages; {@code sent} says whether an email announced them. */
    @Modifying
    @Query("UPDATE ChatMessage m SET m.emailHandledAt = :now, m.emailSent = :sent, m.emailNextAttemptAt = NULL "
            + "WHERE m.id IN :ids")
    void markEmailHandled(@Param("ids") List<Long> ids, @Param("now") LocalDateTime now, @Param("sent") boolean sent);

    /** After a failed send nothing was announced; the messages wait until {@code next}. */
    @Modifying
    @Query("UPDATE ChatMessage m SET m.emailAttempts = m.emailAttempts + 1, m.emailNextAttemptAt = :next "
            + "WHERE m.id IN :ids")
    void recordFailedEmail(@Param("ids") List<Long> ids, @Param("next") LocalDateTime next);

    /** Gives up on the messages that have used up their attempts, so a later one may still be emailed about. */
    @Modifying
    @Query("UPDATE ChatMessage m SET m.emailHandledAt = :now, m.emailNextAttemptAt = NULL "
            + "WHERE m.id IN :ids AND m.emailAttempts >= :limit")
    void giveUpEmail(@Param("ids") List<Long> ids, @Param("limit") int limit, @Param("now") LocalDateTime now);

    interface ThreadKey {
        Integer getProjectId();

        String getFreelancer();
    }

    Optional<ChatMessage> findByIdAndProjectAndFreelancer(Long id, Project project, User freelancer);
}
