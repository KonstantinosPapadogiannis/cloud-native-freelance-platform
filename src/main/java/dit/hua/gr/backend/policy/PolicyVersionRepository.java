package dit.hua.gr.backend.policy;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;

public interface PolicyVersionRepository extends JpaRepository<PolicyVersion, Long> {

    Optional<PolicyVersion> findByDocumentSlugAndVersion(String slug, int version);

    /**
     * Versions of a policy that are in force on {@code asOf} (newest first) and readable by at least one of the
     * given audiences. The audience check is part of the query, so an invisible version is never loaded.
     */
    @Query("""
            SELECT DISTINCT v FROM PolicyVersion v JOIN v.audiences a
            WHERE v.document.slug = :slug AND v.effectiveFrom <= :asOf AND a IN :audiences
            ORDER BY v.version DESC""")
    List<PolicyVersion> findVisible(@Param("slug") String slug, @Param("asOf") LocalDate asOf,
                                    @Param("audiences") Set<String> audiences);
}
