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

    /** Every stored version with its policy, for indexing the whole corpus; the audiences travel with each version. */
    @Query("SELECT v FROM PolicyVersion v JOIN FETCH v.document")
    List<PolicyVersion> findAllWithDocument();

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

    /** Every version, past or upcoming, readable by at least one of the audiences; newest first per policy. */
    @Query("""
            SELECT DISTINCT v FROM PolicyVersion v JOIN FETCH v.document d JOIN v.audiences a
            WHERE a IN :audiences
            ORDER BY v.version DESC""")
    List<PolicyVersion> findAllVisible(@Param("audiences") Set<String> audiences);

    /** The readable versions of one policy, past or upcoming, newest first. */
    @Query("""
            SELECT DISTINCT v FROM PolicyVersion v JOIN FETCH v.document d JOIN v.audiences a
            WHERE d.slug = :slug AND a IN :audiences
            ORDER BY v.version DESC""")
    List<PolicyVersion> findVisibleHistory(@Param("slug") String slug, @Param("audiences") Set<String> audiences);

    /** One version by number, only if readable by at least one of the audiences. */
    @Query("""
            SELECT DISTINCT v FROM PolicyVersion v JOIN FETCH v.document d JOIN v.audiences a
            WHERE d.slug = :slug AND v.version = :version AND a IN :audiences""")
    Optional<PolicyVersion> findVisibleVersion(@Param("slug") String slug, @Param("version") int version,
                                               @Param("audiences") Set<String> audiences);
}
