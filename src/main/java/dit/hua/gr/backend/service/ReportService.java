package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ReportDTO;
import dit.hua.gr.backend.dto.ReportRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.Report;
import dit.hua.gr.backend.model.ReportStatus;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.ReportRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.Map;

import java.util.List;
import java.util.stream.Collectors;

@Service
public class ReportService {
    private final ReportRepository reportRepository;
    private final ProjectRepository projectRepository;
    private final ApplicationRepository applicationRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;

    public ReportService(ReportRepository reportRepository, ProjectRepository projectRepository,
                         ApplicationRepository applicationRepository, UserRepository userRepository,
                         NotificationService notificationService) {
        this.reportRepository = reportRepository;
        this.projectRepository = projectRepository;
        this.applicationRepository = applicationRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
    }

    /** Files a report. Only the project's client, its assigned freelancer or an applicant may report on it. */
    @Transactional
    public ReportDTO create(User reporter, ReportRequest request) {
        Project project = projectRepository.findById(request.projectId()).orElseThrow(() ->
                new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project " + request.projectId() + " not found"));
        boolean isClient = project.getClient() != null && Objects.equals(project.getClient().getId(), reporter.getId());
        boolean isAssigned = project.getFreelancer() != null && Objects.equals(project.getFreelancer().getId(), reporter.getId());
        if (!isClient && !isAssigned && !applicationRepository.existsByProjectAndFreelancer(project, reporter)) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN,
                    "You can only report projects you are involved in");
        }
        Report report = new Report();
        report.setProject(project);
        report.setReporter(reporter);
        report.setDescription(request.reason().trim());
        report.setStatus(ReportStatus.PENDING);
        if (request.reportedUserId() != null) {
            report.setReportedUser(resolveReportedUser(project, reporter, request.reportedUserId()));
        }
        report.setChatFreelancer(conversationOf(project, reporter, isClient, report.getReportedUser()));
        Report saved = reportRepository.save(report);
        notificationService.notifyAdmins(NotificationType.REPORT_SUBMITTED,
                Map.of("projectId", String.valueOf(project.getId()), "projectTitle", project.getTitle(),
                        "username", reporter.getUsername()));
        return convertToDTO(saved);
    }

    /**
     * A freelancer's report only ever concerns their own conversation. The client's concerns the reported
     * freelancer's, or the assignee's at this moment.
     */
    private static User conversationOf(Project project, User reporter, boolean byClient, User reportedUser) {
        if (!byClient) {
            return reporter;
        }
        return reportedUser != null ? reportedUser : project.getFreelancer();
    }

    public Report createReport(Report report) {
        return reportRepository.save(report);
    }

    /** The reported user must be another participant of the project; the error never reveals whether an id exists. */
    private User resolveReportedUser(Project project, User reporter, Integer reportedUserId) {
        boolean participant = !Objects.equals(reportedUserId, reporter.getId())
                && (project.getClient() != null && Objects.equals(project.getClient().getId(), reportedUserId)
                || project.getFreelancer() != null && Objects.equals(project.getFreelancer().getId(), reportedUserId)
                || applicationRepository.findByProject(project).stream()
                        .anyMatch(a -> a.getFreelancer() != null && Objects.equals(a.getFreelancer().getId(), reportedUserId)));
        if (!participant) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                    "The reported user must be another participant of the project");
        }
        return userRepository.getReferenceById(reportedUserId);
    }

    public List<ReportDTO> getAllReports() {
        return reportRepository.findAll().stream()
            .map(this::convertToDTO)
            .collect(Collectors.toList());
    }

    public Report updateReportStatus(Integer reportId, ReportStatus status, String adminResponse) {
        Report report = reportRepository.findById(reportId)
            .orElseThrow(() -> new RuntimeException("Report not found"));
        
        report.setStatus(status);
        if (adminResponse != null && !adminResponse.trim().isEmpty()) {
            report.setAdminResponse(adminResponse);
        }
        
        return reportRepository.save(report);
    }

    private ReportDTO convertToDTO(Report report) {
        return new ReportDTO(
            report.getId(),
            report.getProject() != null ? report.getProject().getId() : null,
            report.getProjectTitle(),
            report.getReporterUsername(),
            report.getDescription(),
            report.getStatus(),
            report.getCreatedAt(),
            report.getAdminResponse()
        );
    }
} 