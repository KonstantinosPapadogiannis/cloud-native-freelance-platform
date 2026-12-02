package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.AuthSession;
import dit.hua.gr.backend.model.SessionMethod;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface AuthSessionRepository extends JpaRepository<AuthSession, UUID> {

    /** Moves the idle deadline of a live session. One statement, so an idle session can never come back. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            UPDATE AuthSession s SET s.lastActivityAt = :now
            WHERE s.id = :id AND s.userId = :userId AND s.revokedAt IS NULL
              AND s.expiresAt > :now AND s.lastActivityAt > :idleCutoff""")
    int touch(
            @Param("id") UUID id,
            @Param("userId") Integer userId,
            @Param("now") Instant now,
            @Param("idleCutoff") Instant idleCutoff);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(
            "UPDATE AuthSession s SET s.revokedAt = :now WHERE s.id = :id AND s.userId = :userId AND s.revokedAt IS NULL")
    int revoke(@Param("id") UUID id, @Param("userId") Integer userId, @Param("now") Instant now);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            UPDATE AuthSession s SET s.revokedAt = :now
            WHERE s.userId = :userId AND s.method = :method AND s.id <> :keep AND s.revokedAt IS NULL""")
    int revokeOpenedWith(
            @Param("userId") Integer userId,
            @Param("method") SessionMethod method,
            @Param("keep") UUID keep,
            @Param("now") Instant now);

    @Query("""
            SELECT s.id FROM AuthSession s
            WHERE s.id IN :ids AND s.revokedAt IS NULL AND s.expiresAt > :now AND s.lastActivityAt > :idleCutoff""")
    List<UUID> findActive(
            @Param("ids") Collection<UUID> ids, @Param("now") Instant now, @Param("idleCutoff") Instant idleCutoff);

    /** Idle rows stay until they expire, so their next request still reads as an idle sign-out. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM AuthSession s WHERE s.expiresAt < :now OR s.revokedAt IS NOT NULL")
    int deleteEnded(@Param("now") Instant now);
}
