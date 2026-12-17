package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.MessageDTO;
import dit.hua.gr.backend.dto.MyReportDTO;
import dit.hua.gr.backend.dto.ReportDTO;
import dit.hua.gr.backend.dto.ReportRequest;
import dit.hua.gr.backend.dto.ReportUpdateRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Report;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.ChatService;
import dit.hua.gr.backend.service.MinioService;
import dit.hua.gr.backend.service.NotificationService;
import dit.hua.gr.backend.service.ProjectService;
import dit.hua.gr.backend.service.ReportService;
import dit.hua.gr.backend.service.UserService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/report")
public class ReportController {
    private final ReportService reportService;
    private final ProjectService projectService;
    private final UserService userService;
    private final NotificationService notificationService;
    private final MinioService minio;

    public ReportController(
            ReportService reportService,
            ProjectService projectService,
            UserService userService,
            NotificationService notificationService,
            MinioService minio) {
        this.minio = minio;
        this.reportService = reportService;
        this.projectService = projectService;
        this.userService = userService;
        this.notificationService = notificationService;
    }

    @PreAuthorize("hasAnyRole('CLIENT', 'FREELANCER')")
    @PostMapping
    public ResponseEntity<MyReportDTO> createReport(
            Authentication authentication, @Valid @RequestBody ReportRequest request) {
        User reporter = userService
                .findUserByUsername(authentication.getName())
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
        return ResponseEntity.status(HttpStatus.CREATED).body(reportService.create(reporter, request));
    }

    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping
    public ResponseEntity<List<ReportDTO>> getAllReports() {
        return ResponseEntity.ok(reportService.getAllReports());
    }

    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/{id}/messages")
    public ResponseEntity<List<MessageDTO>> getMessages(
            Authentication authentication,
            @PathVariable Integer id,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        ChatService.MessagePage result = reportService.getMessages(authentication.getName(), id, page, size);
        return ResponseEntity.ok()
                .header("X-Total-Count", String.valueOf(result.total()))
                .body(result.messages().stream().map(MessageDTO::from).toList());
    }

    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/{id}/attachments/{messageId}")
    public ResponseEntity<Resource> getAttachment(
            Authentication authentication, @PathVariable Integer id, @PathVariable Long messageId) {
        return ChatController.download(minio, reportService.getAttachment(authentication.getName(), id, messageId));
    }

    @PreAuthorize("hasAnyRole('CLIENT', 'FREELANCER')")
    @GetMapping("/mine")
    public ResponseEntity<List<MyReportDTO>> myReports(Authentication authentication) {
        User reporter = userService
                .findUserByUsername(authentication.getName())
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(reportService.listMine(reporter));
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PutMapping("/{id}")
    public ResponseEntity<ReportDTO> updateReport(
            @PathVariable Integer id, @Valid @RequestBody ReportUpdateRequest request) {
        ReportService.Review review = reportService.review(
                id, request.status(), request.adminResponse(), request.reporterReply(), request.previousReply());
        Report report = review.report();
        // Only ids and the title travel in a notification, never the reply: the reporter reads it on the page.
        Map<String, String> params = Map.of(
                "projectId", String.valueOf(report.getProject().getId()),
                "projectTitle", report.getProject().getTitle());
        if (review.statusChanged()) {
            notificationService.notify(
                    report.getReporter(),
                    NotificationType.REPORT_STATUS_CHANGED,
                    Map.of(
                            "projectId", params.get("projectId"),
                            "projectTitle", params.get("projectTitle"),
                            "status", report.getStatus().name()));
        }
        switch (review.replyChange()) {
            case ADDED -> notificationService.notify(report.getReporter(), NotificationType.REPORT_REPLY_ADDED, params);
            case UPDATED ->
                notificationService.notify(report.getReporter(), NotificationType.REPORT_REPLY_UPDATED, params);
            case NONE -> {}
        }
        return ResponseEntity.ok(reportService.convertToDTO(report));
    }
}
