package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.Report;
import dit.hua.gr.backend.model.ReportStatus;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface ReportRepository extends JpaRepository<Report, Integer> {
    List<Report> findByProject(Project project);

    boolean existsByProject(Project project);

    long countByStatus(ReportStatus status);
}
