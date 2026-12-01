package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.SignUpTicket;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface SignUpTicketRepository extends JpaRepository<SignUpTicket, Long> {

    /** Write-locked so two polls with the same ticket cannot both open a session. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<SignUpTicket> findByTokenHash(String tokenHash);

    @Modifying
    @Query("DELETE FROM SignUpTicket t WHERE t.expiresAt < :now")
    void deleteExpired(@Param("now") Instant now);
}
