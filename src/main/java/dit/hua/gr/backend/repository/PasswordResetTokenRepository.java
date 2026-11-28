package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.PasswordResetToken;
import dit.hua.gr.backend.model.User;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
public interface PasswordResetTokenRepository extends JpaRepository<PasswordResetToken, Long> {

    /** Write-locked so two concurrent requests with the same token cannot both succeed. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<PasswordResetToken> findByTokenHash(String tokenHash);

    long countByUserAndCreatedAtAfter(User user, Instant after);

    List<PasswordResetToken> findByUserAndUsedAtIsNull(User user);

    @Modifying
    @Query("DELETE FROM PasswordResetToken t WHERE t.createdAt < :before")
    void deleteByCreatedAtBefore(@Param("before") Instant before);
}
