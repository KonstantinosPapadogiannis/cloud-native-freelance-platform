package dit.hua.gr.backend.knowledge;

import java.time.Instant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface QueryLogRepository extends JpaRepository<QueryLog, Long> {

    @Modifying
    @Query("update QueryLog q set q.userId = null where q.createdAt < :cutoff and q.userId is not null")
    int detachUsersBefore(@Param("cutoff") Instant cutoff);

    @Modifying
    @Query("delete from QueryLog q where q.createdAt < :cutoff")
    int deleteBefore(@Param("cutoff") Instant cutoff);
}
