package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.MessageDTO;
import dit.hua.gr.backend.dto.ReportDTO;
import dit.hua.gr.backend.dto.ReportRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import dit.hua.gr.backend.model.Report;
import dit.hua.gr.backend.model.ReportStatus;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.ChatService;
import dit.hua.gr.backend.service.ReportService;
import dit.hua.gr.backend.service.ProjectService;
import dit.hua.gr.backend.service.UserService;
import dit.hua.gr.backend.service.NotificationService;
import dit.hua.gr.backend.model.NotificationType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/report")
public class ReportController {
    private final ReportService reportService;
    private final ProjectService projectService;
    private final UserService userService;
    private final NotificationService notificationService;

    public ReportController(ReportService reportService, ProjectService projectService, UserService userService,
            NotificationService notificationService) {
        this.reportService = reportService;
        this.projectService = projectService;
        this.userService = userService;
        this.notificationService = notificationService;
    }

    @PreAuthorize("hasAnyRole('CLIENT', 'FREELANCER')")
    @PostMapping
    public ResponseEntity<ReportDTO> createReport(Authentication authentication, @Valid @RequestBody ReportRequest request) {
        User reporter = userService.findUserByUsername(authentication.getName()).orElseThrow(() ->
                new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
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
        return ResponseEntity.ok().header("X-Total-Count", String.valueOf(result.total()))
                .body(result.messages().stream().map(MessageDTO::from).toList());
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PutMapping("/{id}")
    public ResponseEntity<ReportDTO> updateReport(
            @PathVariable Integer id,
            @RequestBody Map<String, String> updateRequest) {
        try {
            ReportStatus status = ReportStatus.valueOf(updateRequest.get("status"));
            String adminResponse = updateRequest.get("adminResponse");

            Report updatedReport = reportService.updateReportStatus(id, status, adminResponse);

            // Create notification for the reporter
            notificationService.notify(
                    updatedReport.getReporter(),
                    NotificationType.REPORT_STATUS_CHANGED,
                    Map.of("projectId", String.valueOf(updatedReport.getProject().getId()),
                            "projectTitle", updatedReport.getProject().getTitle(),
                            "status", status.name()));

            return ResponseEntity.ok(reportService.convertToDTO(updatedReport));
        } catch (Exception e) {
            return ResponseEntity.badRequest().build();
        }
    }
}