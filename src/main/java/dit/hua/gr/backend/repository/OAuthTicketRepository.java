package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.OAuthTicket;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;

@Repository
public interface OAuthTicketRepository extends JpaRepository<OAuthTicket, String> {

    /** Write-locked, so a second use waits for the first and then finds the row gone. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT r FROM OAuthTicket r WHERE r.codeHash = :hash")
    Optional<OAuthTicket> lockByCodeHash(@Param("hash") String hash);

    @Modifying(flushAutomatically = true)
    @Query("DELETE FROM OAuthTicket r WHERE r.expiresAt < :cutoff")
    void deleteByExpiresAtBefore(@Param("cutoff") Instant cutoff);
}
