package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.Report;
import dit.hua.gr.backend.model.ReportStatus;
import dit.hua.gr.backend.model.User;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface ReportRepository extends JpaRepository<Report, Integer> {
    List<Report> findByProject(Project project);

    /** The report with its row locked until the transaction ends, so two admins' decisions run one after the other. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Report r where r.id = :id")
    Optional<Report> findForUpdateById(@Param("id") Integer id);

    List<Report> findByReporterOrderByCreatedAtDescIdDesc(User reporter);

    boolean existsByProject(Project project);

    long countByStatus(ReportStatus status);
}
