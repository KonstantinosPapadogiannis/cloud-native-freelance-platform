package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.AdminStatsDTO;
import dit.hua.gr.backend.dto.FreelancerStatsDTO;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.ReportStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.ReportRepository;
import dit.hua.gr.backend.repository.ReviewRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class StatsService {

    private final UserRepository users;
    private final ProjectRepository projects;
    private final ApplicationRepository applications;
    private final ReportRepository reports;
    private final ReviewRepository reviews;

    public StatsService(
            UserRepository users,
            ProjectRepository projects,
            ApplicationRepository applications,
            ReportRepository reports,
            ReviewRepository reviews) {
        this.users = users;
        this.projects = projects;
        this.applications = applications;
        this.reports = reports;
        this.reviews = reviews;
    }

    public AdminStatsDTO admin() {
        Map<String, Long> byProject = new LinkedHashMap<>();
        long totalProjects = 0;
        for (ProjectStatus s : ProjectStatus.values()) {
            long n = projects.countByProjectStatus(s);
            byProject.put(s.name(), n);
            totalProjects += n;
        }
        Map<String, Long> byReport = new LinkedHashMap<>();
        for (ReportStatus s : ReportStatus.values()) {
            byReport.put(s.name(), reports.countByStatus(s));
        }
        long open = byReport.get(ReportStatus.PENDING.name()) + byReport.get(ReportStatus.IN_REVIEW.name());
        long clients = users.countByRole(Role.CLIENT);
        long freelancers = users.countByRole(Role.FREELANCER);
        long admins = users.countByRole(Role.ADMIN);
        long reviewCount = reviews.count();
        return new AdminStatsDTO(
                clients + freelancers + admins,
                clients,
                freelancers,
                admins,
                users.countUnverified(),
                totalProjects,
                byProject,
                byReport,
                open,
                reviewCount);
    }

    public FreelancerStatsDTO freelancer(User user) {
        long accepted = applications.countByFreelancerAndApplicationStatus(user, ApplicationStatus.APPROVED);
        long rejected = applications.countByFreelancerAndApplicationStatus(user, ApplicationStatus.REJECTED);
        long waiting = applications.countByFreelancerAndApplicationStatus(user, ApplicationStatus.WAITING);
        long decided = accepted + rejected;
        long reviewCount = reviews.countByTarget(user);
        Double avg = reviewCount == 0 ? null : ProfileMapper.round(reviews.averageFor(user));
        return new FreelancerStatsDTO(
                projects.countByFreelancerAndProjectStatus(user, ProjectStatus.IN_PROGRESS),
                projects.countByFreelancerAndProjectStatus(user, ProjectStatus.COMPLETED),
                waiting,
                accepted,
                rejected,
                decided == 0 ? null : (double) accepted / decided,
                projects.sumCompletedBudget(user),
                avg,
                reviewCount);
    }
}
