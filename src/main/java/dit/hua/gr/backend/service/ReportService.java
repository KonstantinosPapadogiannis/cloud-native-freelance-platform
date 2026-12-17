package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.MyReportDTO;
import dit.hua.gr.backend.dto.ReportDTO;
import dit.hua.gr.backend.dto.ReportRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.Report;
import dit.hua.gr.backend.model.ReportChatAccess;
import dit.hua.gr.backend.model.ReportStatus;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.ReportChatAccessRepository;
import dit.hua.gr.backend.repository.ReportRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReportService {
    private static final Logger log = LoggerFactory.getLogger(ReportService.class);

    private final ReportRepository reportRepository;
    private final ProjectRepository projectRepository;
    private final ApplicationRepository applicationRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final ChatService chatService;
    private final ReportChatAccessRepository accessRepository;

    public ReportService(
            ReportRepository reportRepository,
            ProjectRepository projectRepository,
            ApplicationRepository applicationRepository,
            UserRepository userRepository,
            NotificationService notificationService,
            ChatService chatService,
            ReportChatAccessRepository accessRepository) {
        this.reportRepository = reportRepository;
        this.projectRepository = projectRepository;
        this.applicationRepository = applicationRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
        this.chatService = chatService;
        this.accessRepository = accessRepository;
    }

    /** Files a report. Only the project's client, its assigned freelancer or an applicant may report on it. */
    @Transactional
    public MyReportDTO create(User reporter, ReportRequest request) {
        Project project = projectRepository
                .findById(request.projectId())
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project " + request.projectId() + " not found"));
        boolean isClient = project.getClient() != null
                && Objects.equals(project.getClient().getId(), reporter.getId());
        boolean isAssigned = project.getFreelancer() != null
                && Objects.equals(project.getFreelancer().getId(), reporter.getId());
        if (!isClient && !isAssigned && !applicationRepository.existsByProjectAndFreelancer(project, reporter)) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, "You can only report projects you are involved in");
        }
        Report report = new Report();
        report.setProject(project);
        report.setReporter(reporter);
        report.setDescription(request.reason().trim());
        report.setStatus(ReportStatus.PENDING);
        boolean fromThread =
                request.freelancer() != null && !request.freelancer().isBlank();
        if (fromThread && isClient) {
            // An unknown name has no id, which the participant check refuses like any outsider.
            Integer named = userRepository
                    .findByUsername(request.freelancer())
                    .map(User::getId)
                    .orElse(null);
            report.setReportedUser(resolveReportedUser(project, reporter, named));
        } else if (request.reportedUserId() != null) {
            report.setReportedUser(resolveReportedUser(project, reporter, request.reportedUserId()));
        } else if (fromThread) {
            report.setReportedUser(project.getClient());
        }
        report.setChatFreelancer(conversationOf(project, reporter, isClient, report.getReportedUser()));
        Report saved = reportRepository.save(report);
        notificationService.notifyAdmins(
                NotificationType.REPORT_SUBMITTED,
                Map.of(
                        "projectId",
                        String.valueOf(project.getId()),
                        "projectTitle",
                        project.getTitle(),
                        "username",
                        reporter.getUsername()));
        return MyReportDTO.from(saved);
    }

    /** The reports the caller filed, newest first, as they may see them. */
    @Transactional(readOnly = true)
    public List<MyReportDTO> listMine(User reporter) {
        return reportRepository.findByReporterOrderByCreatedAtDescIdDesc(reporter).stream()
                .map(MyReportDTO::from)
                .toList();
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

    /**
     * The conversation an open report is about, for an admin to read. Nothing is marked as read and the
     * participants see no sign of it; every successful read is recorded in {@code report_chat_access} and logged.
     */
    @Transactional
    public ChatService.MessagePage getMessages(String adminUsername, Integer reportId, int page, int size) {
        Report report = openConversationReport(reportId);
        ChatService.MessagePage result =
                chatService.history(report.getProject(), report.getChatFreelancer(), page, size);
        accessRepository.save(ReportChatAccess.ofPage(
                report, userRepository.findByUsername(adminUsername).orElse(null), adminUsername, page));
        log.info("Admin {} read the conversation of report {}, page {}", adminUsername, reportId, page);
        return result;
    }

    /** A file from the conversation an open report is about; recorded and logged like a page of it. */
    @Transactional
    public ChatService.StoredAttachment getAttachment(String adminUsername, Integer reportId, Long messageId) {
        Report report = openConversationReport(reportId);
        ChatService.StoredAttachment file =
                chatService.attachment(report.getProject(), report.getChatFreelancer(), messageId);
        accessRepository.save(ReportChatAccess.ofAttachment(
                report, userRepository.findByUsername(adminUsername).orElse(null), adminUsername, messageId));
        log.info("Admin {} opened the file of message {} through report {}", adminUsername, messageId, reportId);
        return file;
    }

    private Report openConversationReport(Integer reportId) {
        Report report = reportRepository
                .findById(reportId)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Report " + reportId + " not found"));
        if (report.getChatFreelancer() == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "This report concerns no conversation");
        }
        if (!isOpen(report)) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    ErrorCode.FORBIDDEN,
                    "The conversation can only be read while the report is open");
        }
        return report;
    }

    private static boolean isOpen(Report report) {
        return report.getStatus() == ReportStatus.PENDING || report.getStatus() == ReportStatus.IN_REVIEW;
    }

    public Report createReport(Report report) {
        return reportRepository.save(report);
    }

    /**
     * The reported user must be another participant of the project; the error never reveals whether an id exists.
     * A freelancer deals only with the client, so theirs can be nobody else: any other answer would tell them
     * who else applied or was hired.
     */
    private User resolveReportedUser(Project project, User reporter, Integer reportedUserId) {
        boolean isClient = project.getClient() != null
                && Objects.equals(project.getClient().getId(), reporter.getId());
        boolean participant = !Objects.equals(reportedUserId, reporter.getId())
                && (project.getClient() != null
                                && Objects.equals(project.getClient().getId(), reportedUserId)
                        || isClient
                                && (project.getFreelancer() != null
                                                && Objects.equals(
                                                        project.getFreelancer().getId(), reportedUserId)
                                        || applicationRepository.findByProject(project).stream()
                                                .anyMatch(a -> a.getFreelancer() != null
                                                        && Objects.equals(
                                                                a.getFreelancer()
                                                                        .getId(),
                                                                reportedUserId))));
        if (!participant) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorCode.VALIDATION_FAILED,
                    "The reported user must be another participant of the project");
        }
        return userRepository.getReferenceById(reportedUserId);
    }

    public List<ReportDTO> getAllReports() {
        return reportRepository.findAll().stream().map(this::convertToDTO).collect(Collectors.toList());
    }

    /** What one admin decision changed, so the caller can tell the reporter exactly that and nothing more. */
    public record Review(Report report, boolean statusChanged, Report.ReplyChange replyChange) {}

    /**
     * An admin's decision. Closing needs a non-blank reply for the reporter, sent now or already stored; that is
     * checked before anything is changed, so a refused closing leaves the report exactly as it was. A closed
     * report may still have its reply corrected; its status is only what the admin sends.
     */
    @Transactional
    public Review review(
            Integer reportId,
            ReportStatus newStatus,
            String adminResponse,
            String reporterReply,
            String previousReply) {
        Report report = reportRepository
                .findForUpdateById(reportId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Report not found"));
        ReportStatus status = newStatus != null ? newStatus : report.getStatus();
        boolean closing = status == ReportStatus.RESOLVED || status == ReportStatus.DISMISSED;
        boolean replyGiven = reporterReply != null && !reporterReply.isBlank();
        boolean replyStored = report.getReporterReply() != null;
        String stored = Objects.requireNonNullElse(report.getReporterReply(), "");
        if (replyGiven
                && previousReply != null
                && !previousReply.trim().equals(stored)
                && !reporterReply.trim().equals(stored)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorCode.REPLY_CONFLICT,
                    "The reply has changed since it was read. Nothing was saved; read it again and retry.");
        }
        if (closing && !replyGiven && !replyStored) {
            throw new ApiException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    ErrorCode.REPLY_REQUIRED,
                    "A report cannot be closed without a reply for the person who filed it. Write it in the admin"
                            + " screen, or pass it explicitly as reporter_reply (reporterReply).");
        }
        boolean statusChanged = report.getStatus() != status;
        report.setStatus(status);
        if (adminResponse != null && !adminResponse.trim().isEmpty()) {
            report.setAdminResponse(adminResponse);
        }
        Report.ReplyChange change = report.applyReporterReply(reporterReply, LocalDateTime.now());
        try {
            return new Review(reportRepository.saveAndFlush(report), statusChanged, change);
        } catch (DataIntegrityViolationException e) {
            // The row lock above makes this rare; the database trigger is the last line if anything else got through.
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorCode.REPLY_CONFLICT,
                    "The reply was changed at the same time by someone else. Nothing was saved; reload and try again.");
        }
    }

    /** The admin-facing view of a report; never the entity, which reaches user records. */
    public ReportDTO convertToDTO(Report report) {
        ReportDTO dto = new ReportDTO(
                report.getId(),
                report.getProject() != null ? report.getProject().getId() : null,
                report.getProjectTitle(),
                report.getReporterUsername(),
                report.getDescription(),
                report.getStatus(),
                report.getCreatedAt(),
                report.getAdminResponse());
        dto.setReporterReply(
                report.getReporterReply(), report.getReporterReplyAt(), report.getReporterReplyUpdatedAt());
        if (report.getReporter() != null) {
            dto.setReporterName(report.getReporter().publicName());
        }
        if (isOpen(report) && report.getChatFreelancer() != null) {
            dto.setConversationFreelancer(report.getChatFreelancer().getUsername());
        }
        return dto;
    }
}
