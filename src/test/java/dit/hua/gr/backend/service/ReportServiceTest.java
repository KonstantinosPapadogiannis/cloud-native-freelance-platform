package dit.hua.gr.backend.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import dit.hua.gr.backend.dto.ReportDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.*;
import dit.hua.gr.backend.repository.ReportChatAccessRepository;
import dit.hua.gr.backend.repository.ReportRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
public class ReportServiceTest {

    @Mock
    private ReportRepository reportRepository;

    @Mock
    private ReportChatAccessRepository accessRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private ChatService chatService;

    @InjectMocks
    private ReportService reportService;

    private Report testReport;
    private User testReporter;
    private Project testProject;

    @BeforeEach
    void setUp() {
        testReporter = new User();
        testReporter.setId(1);
        testReporter.setUsername("testreporter");
        testReporter.setEmail("reporter@test.com");
        testReporter.setPassword("password");
        testReporter.setRole(Role.FREELANCER);
        testReporter.setVerified(true);

        testProject = new Project();
        testProject.setId(1);
        testProject.setTitle("Test Project");
        testProject.setDescription("This is a test project");
        testProject.setProjectStatus(ProjectStatus.IN_PROGRESS);

        testReport = new Report();
        testReport.setId(1);
        testReport.setProject(testProject);
        testReport.setReporter(testReporter);
        testReport.setDescription("This is a test report");
        testReport.setStatus(ReportStatus.PENDING);
        testReport.setCreatedAt(LocalDateTime.now());
    }

    @Test
    void getAllReports_ShouldReturnAllReportsAsDTO() {
        Report report2 = new Report();
        report2.setId(2);
        report2.setProject(testProject);
        report2.setReporter(testReporter);
        report2.setDescription("Another test report");
        report2.setStatus(ReportStatus.IN_REVIEW);
        report2.setCreatedAt(LocalDateTime.now());

        List<Report> reports = Arrays.asList(testReport, report2);
        when(reportRepository.findAll()).thenReturn(reports);

        List<ReportDTO> reportDTOs = reportService.getAllReports();

        assertEquals(2, reportDTOs.size());
        assertEquals(testReport.getId(), reportDTOs.get(0).getId());
        assertEquals(testReport.getDescription(), reportDTOs.get(0).getDescription());
        assertEquals(testReport.getStatus(), reportDTOs.get(0).getStatus());
        assertEquals(report2.getId(), reportDTOs.get(1).getId());
        assertEquals(report2.getDescription(), reportDTOs.get(1).getDescription());
        assertEquals(report2.getStatus(), reportDTOs.get(1).getStatus());
    }

    private void reportIsFound() {
        when(reportRepository.findForUpdateById(1)).thenReturn(Optional.of(testReport));
        lenient()
                .when(reportRepository.saveAndFlush(any(Report.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void review_UpdatesStatusAndInternalNote() {
        reportIsFound();

        ReportService.Review review = reportService.review(1, ReportStatus.IN_REVIEW, "Looking into it", null, null);

        assertEquals(ReportStatus.IN_REVIEW, review.report().getStatus());
        assertEquals("Looking into it", review.report().getAdminResponse());
        assertTrue(review.statusChanged());
        assertEquals(Report.ReplyChange.NONE, review.replyChange());
        verify(reportRepository).saveAndFlush(testReport);
    }

    @Test
    void review_WhenReportDoesNotExist_ShouldThrowException() {
        when(reportRepository.findForUpdateById(999)).thenReturn(Optional.empty());

        Exception exception = assertThrows(
                RuntimeException.class, () -> reportService.review(999, ReportStatus.RESOLVED, "x", "reply", null));

        assertEquals("Report not found", exception.getMessage());
        verify(reportRepository, never()).saveAndFlush(any(Report.class));
    }

    @Test
    void review_BlankAdminNoteKeepsThePreviousOne() {
        testReport.setAdminResponse("Previous response");
        reportIsFound();

        reportService.review(1, ReportStatus.IN_REVIEW, null, null, null);
        assertEquals("Previous response", testReport.getAdminResponse());
        reportService.review(1, ReportStatus.IN_REVIEW, "  ", null, null);
        assertEquals("Previous response", testReport.getAdminResponse());
    }

    @ParameterizedTest
    @EnumSource(
            value = ReportStatus.class,
            names = {"RESOLVED", "DISMISSED"})
    void review_ClosingWithoutAReplyIsRefusedAndChangesNothing(ReportStatus closing) {
        testReport.setAdminResponse("internal");
        reportIsFound();

        for (String blank : new String[] {null, "", "   "}) {
            ApiException refused =
                    assertThrows(ApiException.class, () -> reportService.review(1, closing, "new note", blank, null));
            assertEquals(422, refused.getStatus().value());
            assertEquals(ErrorCode.REPLY_REQUIRED, refused.getCode());
            assertTrue(refused.getMessage().contains("reporter_reply"));
        }

        assertEquals(ReportStatus.PENDING, testReport.getStatus());
        assertEquals("internal", testReport.getAdminResponse());
        assertNull(testReport.getReporterReply());
        assertNull(testReport.getReporterReplyAt());
        verify(reportRepository, never()).saveAndFlush(any(Report.class));
    }

    @Test
    void review_ClosingWithAReplyStoresItAndTimesItOnce() {
        reportIsFound();

        ReportService.Review review = reportService.review(1, ReportStatus.RESOLVED, "internal", "  Λύθηκε.  ", null);

        assertEquals("Λύθηκε.", testReport.getReporterReply());
        assertNotNull(testReport.getReporterReplyAt());
        assertNull(testReport.getReporterReplyUpdatedAt());
        assertEquals(Report.ReplyChange.ADDED, review.replyChange());
    }

    @Test
    void review_ClosingWithAnAlreadyStoredReplyNeedsNoNewOne() {
        reportIsFound();
        reportService.review(1, ReportStatus.IN_REVIEW, null, "First answer", null);
        LocalDateTime first = testReport.getReporterReplyAt();

        ReportService.Review review = reportService.review(1, ReportStatus.RESOLVED, null, null, null);

        assertEquals(ReportStatus.RESOLVED, testReport.getStatus());
        assertEquals("First answer", testReport.getReporterReply());
        assertEquals(first, testReport.getReporterReplyAt());
        assertEquals(Report.ReplyChange.NONE, review.replyChange());
    }

    @Test
    void review_ReplyIsOptionalWhileTheReportIsOpen() {
        reportIsFound();
        assertDoesNotThrow(() -> reportService.review(1, ReportStatus.IN_REVIEW, null, null, null));
        assertDoesNotThrow(() -> reportService.review(1, ReportStatus.PENDING, "note", "", null));
        assertNull(testReport.getReporterReply());
    }

    @Test
    void review_CorrectionMovesOnlyTheUpdateTimestamp() throws Exception {
        reportIsFound();
        reportService.review(1, ReportStatus.IN_REVIEW, null, "First answer", null);
        LocalDateTime first = testReport.getReporterReplyAt();
        Thread.sleep(5);

        ReportService.Review review = reportService.review(1, ReportStatus.IN_REVIEW, null, "Corrected answer", null);

        assertEquals(Report.ReplyChange.UPDATED, review.replyChange());
        assertEquals("Corrected answer", testReport.getReporterReply());
        assertEquals(first, testReport.getReporterReplyAt());
        assertNotNull(testReport.getReporterReplyUpdatedAt());
        assertTrue(testReport.getReporterReplyUpdatedAt().isAfter(first));
    }

    @Test
    void review_BlankOrIdenticalReplyChangesNoTimestamp() {
        reportIsFound();
        reportService.review(1, ReportStatus.IN_REVIEW, null, "Same", null);
        LocalDateTime first = testReport.getReporterReplyAt();

        for (String again : new String[] {null, "", "   ", "Same", "  Same  "}) {
            ReportService.Review review = reportService.review(1, ReportStatus.IN_REVIEW, null, again, null);
            assertEquals(Report.ReplyChange.NONE, review.replyChange());
        }

        assertEquals("Same", testReport.getReporterReply());
        assertEquals(first, testReport.getReporterReplyAt());
        assertNull(testReport.getReporterReplyUpdatedAt());
    }

    @Test
    void review_ReplyCanBeCorrectedAfterClosingWithoutReopening() {
        reportIsFound();
        reportService.review(1, ReportStatus.RESOLVED, null, "First", null);

        ReportService.Review review = reportService.review(1, ReportStatus.RESOLVED, null, "Better", null);

        assertEquals(ReportStatus.RESOLVED, testReport.getStatus());
        assertFalse(review.statusChanged());
        assertEquals(Report.ReplyChange.UPDATED, review.replyChange());
    }

    @Test
    void convertToDTO_ShouldConvertReportToDTO() {
        ReportDTO dto = reportService.convertToDTO(testReport);

        assertEquals(testReport.getId(), dto.getId());
        assertEquals(testReport.getProjectTitle(), dto.getProjectTitle());
        assertEquals(testReport.getReporterUsername(), dto.getReporterUsername());
        assertEquals(testReport.getDescription(), dto.getDescription());
        assertEquals(testReport.getStatus(), dto.getStatus());
        assertEquals(dit.hua.gr.backend.util.IsoTime.format(testReport.getCreatedAt()), dto.getCreatedAt());
        assertEquals(testReport.getAdminResponse(), dto.getAdminResponse());
    }

    @Test
    void readingAnOpenReportRecordsAccess() {
        User admin = new User();
        admin.setId(9);
        admin.setUsername("admin");
        User freelancer = testReporter;
        testReport.setChatFreelancer(freelancer);
        when(reportRepository.findById(1)).thenReturn(Optional.of(testReport));
        when(userRepository.findByUsername("admin")).thenReturn(Optional.of(admin));
        when(chatService.history(testProject, freelancer, 2, 50)).thenReturn(new ChatService.MessagePage(List.of(), 0));

        reportService.getMessages("admin", 1, 2, 50);

        ArgumentCaptor<ReportChatAccess> access = ArgumentCaptor.forClass(ReportChatAccess.class);
        verify(accessRepository).save(access.capture());
        assertSame(testReport, access.getValue().getReport());
        assertSame(admin, access.getValue().getAdmin());
        assertEquals("admin", access.getValue().getAdminUsername());
        assertEquals(2, access.getValue().getPage());
        assertNotNull(access.getValue().getAccessedAt());
    }

    @Test
    void refusedReadRecordsNothing() {
        when(reportRepository.findById(1)).thenReturn(Optional.of(testReport));

        // No conversation, then a closed report
        assertThrows(ApiException.class, () -> reportService.getMessages("admin", 1, 0, 50));
        testReport.setChatFreelancer(testReporter);
        testReport.setStatus(ReportStatus.RESOLVED);
        assertThrows(ApiException.class, () -> reportService.getMessages("admin", 1, 0, 50));

        verifyNoInteractions(accessRepository, chatService);
    }

    @Test
    void review_ACorrectionStampedBeforeTheFirstReplyIsClampedToIt() {
        // a clock that went back (end of daylight saving time) or another instance that runs behind
        LocalDateTime first = LocalDateTime.of(2026, 10, 25, 3, 30);
        Report report = new Report();
        assertEquals(Report.ReplyChange.ADDED, report.applyReporterReply("First", first));

        assertEquals(Report.ReplyChange.UPDATED, report.applyReporterReply("Second", first.minusHours(1)));
        assertEquals(first, report.getReporterReplyUpdatedAt());
        assertFalse(report.getReporterReplyUpdatedAt().isBefore(report.getReporterReplyAt()));

        assertEquals(Report.ReplyChange.UPDATED, report.applyReporterReply("Third", first.plusMinutes(5)));
        assertEquals(first.plusMinutes(5), report.getReporterReplyUpdatedAt());
        assertEquals(first, report.getReporterReplyAt());
    }

    @Test
    void review_NothingEverRemovesOrMovesAStoredReply() {
        reportIsFound();
        reportService.review(1, ReportStatus.RESOLVED, null, "Kept", null);
        LocalDateTime first = testReport.getReporterReplyAt();

        for (String attempt : new String[] {null, "", " ", "\n\t"}) {
            reportService.review(1, ReportStatus.RESOLVED, "note " + attempt, attempt, null);
            assertEquals("Kept", testReport.getReporterReply());
            assertEquals(first, testReport.getReporterReplyAt());
        }
    }

    @Test
    void review_AFailedSaveAtTheDatabaseGuardAnswers409AndMentionsNoInternals() {
        reportIsFound();
        when(reportRepository.saveAndFlush(any(Report.class)))
                .thenThrow(new org.springframework.dao.DataIntegrityViolationException(
                        "reports.reporter_reply_at is immutable once set (report 1)"));

        ApiException conflict = assertThrows(
                ApiException.class, () -> reportService.review(1, ReportStatus.RESOLVED, null, "Reply", null));

        assertEquals(409, conflict.getStatus().value());
        assertEquals(ErrorCode.REPLY_CONFLICT, conflict.getCode());
        assertFalse(conflict.getMessage().contains("immutable"));
        assertFalse(conflict.getMessage().contains("reports."));
    }

    @Test
    void review_TheReportIsReadWithItsRowLocked() {
        reportIsFound();
        reportService.review(1, ReportStatus.IN_REVIEW, null, null, null);
        verify(reportRepository).findForUpdateById(1);
        verify(reportRepository, never()).findById(any());
    }
}
