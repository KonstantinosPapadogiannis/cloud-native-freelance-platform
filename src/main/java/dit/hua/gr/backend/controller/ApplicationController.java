package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.ApplicationDTO;
import dit.hua.gr.backend.dto.ApplyRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.*;
import dit.hua.gr.backend.service.ApplicationService;
import dit.hua.gr.backend.service.UserService;
import dit.hua.gr.backend.service.NotificationService;
import dit.hua.gr.backend.service.MinioService;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.InputStream;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api")
public class ApplicationController {

    private static final Logger log = LoggerFactory.getLogger(ApplicationController.class);

    private static final int MAX_COVER_LETTER = 2000;
    private static final long MAX_CV_BYTES = 5L * 1024 * 1024;
    private static final List<String> CV_EXTENSIONS = List.of(".pdf", ".docx", ".jpg", ".jpeg", ".png");

    private final ApplicationService applicationService;
    private final UserService userService;
    private final NotificationService notificationService;
    private final MinioService minioService;

    @Autowired
    public ApplicationController(ApplicationService applicationService, UserService userService,
            NotificationService notificationService, MinioService minioService) {
        this.applicationService = applicationService;
        this.userService = userService;
        this.notificationService = notificationService;
        this.minioService = minioService;

        // Create the CV bucket on startup if it does not exist yet.
        this.minioService.init();
    }

    private User currentUser(Authentication authentication) {
        return userService.findUserByUsername(authentication.getName()).orElseThrow(() ->
                new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Unknown user"));
    }

    // ---- apply ----

    @PostMapping(value = "/projects/{projectId}/applications", consumes = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasRole('FREELANCER')")
    public ResponseEntity<ApplicationDTO> apply(Authentication authentication, @PathVariable Integer projectId,
            @Valid @RequestBody ApplyRequest request) {
        return submit(currentUser(authentication), projectId, request.coverLetter(), null);
    }

    @PostMapping(value = "/projects/{projectId}/applications", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasRole('FREELANCER')")
    public ResponseEntity<ApplicationDTO> applyWithCv(Authentication authentication, @PathVariable Integer projectId,
            @RequestParam(value = "coverLetter", required = false) String coverLetter,
            @RequestParam(value = "cv", required = false) MultipartFile cv) {
        return submit(currentUser(authentication), projectId, coverLetter, cv);
    }

    private ResponseEntity<ApplicationDTO> submit(User freelancer, Integer projectId, String coverLetter,
            MultipartFile cv) {
        if (coverLetter != null && coverLetter.length() > MAX_COVER_LETTER) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                    "The cover letter can be at most " + MAX_COVER_LETTER + " characters");
        }
        applicationService.requireApplicable(projectId, freelancer); // before uploading anything
        String cvFilePath = null;
        if (cv != null && !cv.isEmpty()) {
            requireAcceptableCv(cv);
            cvFilePath = minioService.uploadFile(cv, freelancer.getUsername(), projectId);
        }
        Application application;
        try {
            application = applicationService.apply(projectId, freelancer, coverLetter, cvFilePath);
        } catch (RuntimeException e) {
            // A concurrent apply or accept can still refuse it, and the uploaded CV would then belong to nothing.
            discardCv(cvFilePath);
            throw e;
        }
        Project project = application.getProject();
        notificationService.notify(
                project.getClient(),
                NotificationType.APPLICATION_RECEIVED,
                Map.of("projectId", String.valueOf(project.getId()), "projectTitle", project.getTitle(),
                        "username", freelancer.getUsername()));
        return ResponseEntity.status(HttpStatus.CREATED).body(applicationService.convertToDTO(application));
    }

    private void discardCv(String cvFilePath) {
        if (cvFilePath == null) {
            return;
        }
        try {
            minioService.deleteFile(cvFilePath);
        } catch (RuntimeException e) {
            log.warn("Could not delete the CV {} of a refused application", cvFilePath, e);
        }
    }

    private static void requireAcceptableCv(MultipartFile cv) {
        String name = Optional.ofNullable(cv.getOriginalFilename()).orElse("").toLowerCase(Locale.ROOT);
        if (CV_EXTENSIONS.stream().noneMatch(name::endsWith)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                    "The CV must be a PDF, DOCX, JPG or PNG file");
        }
        if (cv.getSize() > MAX_CV_BYTES) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED,
                    "The CV can be at most 5 MB");
        }
    }

    // ---- lists ----

    @GetMapping("/me/applications")
    @PreAuthorize("hasRole('FREELANCER')")
    public List<ApplicationDTO> myApplications(Authentication authentication) {
        return toDtos(applicationService.getApplicationsByFreelancer(currentUser(authentication)));
    }

    @GetMapping("/me/project-applications")
    @PreAuthorize("hasRole('CLIENT')")
    public List<ApplicationDTO> applicationsToMyProjects(Authentication authentication) {
        return toDtos(applicationService.getApplicationsByClient(currentUser(authentication)));
    }

    private List<ApplicationDTO> toDtos(List<Application> applications) {
        return applications.stream().map(applicationService::convertToDTO).toList();
    }

    // ---- decisions ----

    @PutMapping("/application/{applicationId}/approve")
    @PreAuthorize("@access.isProjectOwnerOfApplication(#applicationId)")
    public ResponseEntity<ApplicationDTO> acceptApplication(Authentication authentication,
            @PathVariable Integer applicationId) {
        Application accepted = applicationService.accept(applicationId, currentUser(authentication));
        notificationService.notify(
                accepted.getFreelancer(),
                NotificationType.APPLICATION_ACCEPTED,
                Map.of("projectId", String.valueOf(accepted.getProject().getId()),
                        "projectTitle", accepted.getProject().getTitle()));
        return ResponseEntity.ok(applicationService.convertToDTO(accepted));
    }

    @PutMapping("/application/{applicationId}/reject")
    @PreAuthorize("@access.isProjectOwnerOfApplication(#applicationId)")
    public ResponseEntity<ApplicationDTO> rejectApplication(@PathVariable Integer applicationId) {
        Application rejected = applicationService.reject(applicationId);
        notificationService.notify(
                rejected.getFreelancer(),
                NotificationType.APPLICATION_REJECTED,
                Map.of("projectId", String.valueOf(rejected.getProject().getId()),
                        "projectTitle", rejected.getProject().getTitle()));
        return ResponseEntity.ok(applicationService.convertToDTO(rejected));
    }

    @GetMapping("/application/{applicationId}/download-cv")
    @PreAuthorize("@access.canDownloadCv(#applicationId)")
    public ResponseEntity<Resource> downloadCV(@PathVariable Integer applicationId) {
        Optional<Application> applicationOpt = applicationService.getApplicationById(applicationId);
        
        if (applicationOpt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        
        Application application = applicationOpt.get();
        
        if (application.getCvFilePath() == null) {
            return ResponseEntity.notFound().build();
        }

        try {
            InputStream inputStream = minioService.getFile(application.getCvFilePath());
            InputStreamResource resource = new InputStreamResource(inputStream);

            String filename = application.getCvFilePath().substring(application.getCvFilePath().lastIndexOf("/") + 1);
            
            // Pick the content type from the file extension.
            String extension = filename.substring(filename.lastIndexOf(".")).toLowerCase();
            MediaType mediaType;
            
            if (extension.equals(".pdf")) {
                mediaType = MediaType.APPLICATION_PDF;
            } else if (extension.equals(".docx")) {
                mediaType = MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
            } else if (extension.equals(".doc")) {
                mediaType = MediaType.parseMediaType("application/msword");
            } else if (extension.equals(".jpg") || extension.equals(".jpeg")) {
                mediaType = MediaType.IMAGE_JPEG;
            } else if (extension.equals(".png")) {
                mediaType = MediaType.IMAGE_PNG;
            } else {
                mediaType = MediaType.APPLICATION_OCTET_STREAM;
            }

            return ResponseEntity.ok()
                    .contentType(mediaType)
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                    .body(resource);
        } catch (Exception e) {
            log.error("Could not stream the CV of application {}", applicationId, e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }
}
