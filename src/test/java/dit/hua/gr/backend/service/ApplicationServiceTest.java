package dit.hua.gr.backend.service;

import dit.hua.gr.backend.util.IsoTime;
import dit.hua.gr.backend.dto.ApplicationDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.*;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class ApplicationServiceTest {

    @Mock
    private ApplicationRepository applicationRepository;

    @Mock
    private ProjectRepository projectRepository;

    @Mock
    private UserService userService;

    @Mock
    private ProjectService projectService;

    @Mock
    private ProjectStateMachine stateMachine;

    @Mock
    private NotificationService notificationService;

    @Mock
    private RowLocks rowLocks;

    @InjectMocks
    private ApplicationService applicationService;

    private User testClient;
    private User testFreelancer;
    private Project testProject;
    private Application testApplication;

    @BeforeEach
    void setUp() {
        // Δημιουργία test client
        testClient = new User();
        testClient.setId(1);
        testClient.setUsername("testclient");
        testClient.setEmail("client@test.com");
        testClient.setPassword("password");
        testClient.setRole(Role.CLIENT);
        testClient.setVerified(true);

        // Δημιουργία test freelancer
        testFreelancer = new User();
        testFreelancer.setId(2);
        testFreelancer.setUsername("testfreelancer");
        testFreelancer.setEmail("freelancer@test.com");
        testFreelancer.setPassword("password");
        testFreelancer.setRole(Role.FREELANCER);
        testFreelancer.setVerified(true);

        // Δημιουργία test project
        testProject = new Project();
        testProject.setId(1);
        testProject.setTitle("Test Project");
        testProject.setDescription("This is a test project");
        testProject.setBudget(1000.0);
        testProject.setDeadline(LocalDate.now().plusDays(30));
        testProject.setCreated_at(LocalDateTime.now());
        testProject.setClient(testClient);
        testProject.setProjectStatus(ProjectStatus.APPROVED);

        // Δημιουργία test application
        testApplication = new Application();
        testApplication.setId(1);
        testApplication.setProject(testProject);
        testApplication.setFreelancer(testFreelancer);
        testApplication.setCover_letter("I am interested in this project");
        testApplication.setCreated_at(LocalDateTime.now());
        testApplication.setApplicationStatus(ApplicationStatus.WAITING);
    }

    @Test
    void getApplicationsByClient_ShouldReturnClientApplications() {
        // Arrange
        List<Application> applications = Arrays.asList(testApplication);
        when(userService.findUserByUsername("testclient")).thenReturn(Optional.of(testClient));
        when(applicationRepository.findByClient(1)).thenReturn(applications);

        // Act
        List<Application> result = applicationService.getApplicationsByClient(testClient);

        // Assert
        assertEquals(1, result.size());
        assertEquals(testApplication.getId(), result.get(0).getId());
        verify(userService).findUserByUsername("testclient");
        verify(applicationRepository).findByClient(1);
    }

    @Test
    void getApplicationsByClient_WhenClientNotFound_ShouldThrowException() {
        // Arrange
        User nonExistentClient = new User();
        nonExistentClient.setUsername("nonexistent");
        when(userService.findUserByUsername("nonexistent")).thenReturn(Optional.empty());

        // Act & Assert
        Exception exception = assertThrows(RuntimeException.class, () -> {
            applicationService.getApplicationsByClient(nonExistentClient);
        });

        assertEquals("Client not found with username: nonexistent", exception.getMessage());
        verify(userService).findUserByUsername("nonexistent");
        verify(applicationRepository, never()).findByClient(anyInt());
    }

    @Test
    void getApplicationsByFreelancer_ShouldReturnFreelancerApplications() {
        // Arrange
        List<Application> applications = Arrays.asList(testApplication);
        when(applicationRepository.findByFreelancer(testFreelancer)).thenReturn(applications);

        // Act
        List<Application> result = applicationService.getApplicationsByFreelancer(testFreelancer);

        // Assert
        assertEquals(1, result.size());
        assertEquals(testApplication.getId(), result.get(0).getId());
        verify(applicationRepository).findByFreelancer(testFreelancer);
    }

    @Test
    void getApplicationsByProject_ShouldReturnProjectApplications() {
        // Arrange
        List<Application> applications = Arrays.asList(testApplication);
        when(applicationRepository.findByProject(testProject)).thenReturn(applications);

        // Act
        List<Application> result = applicationService.getApplicationsByProject(testProject);

        // Assert
        assertEquals(1, result.size());
        assertEquals(testApplication.getId(), result.get(0).getId());
        verify(applicationRepository).findByProject(testProject);
    }

    @Test
    void getApplicationsByStatus_ShouldReturnApplicationsWithSpecificStatus() {
        // Arrange
        List<Application> applications = Arrays.asList(testApplication);
        when(applicationRepository.findByApplicationStatus(ApplicationStatus.WAITING)).thenReturn(applications);

        // Act
        List<Application> result = applicationService.getApplicationsByStatus(ApplicationStatus.WAITING);

        // Assert
        assertEquals(1, result.size());
        assertEquals(ApplicationStatus.WAITING, result.get(0).getApplicationStatus());
        verify(applicationRepository).findByApplicationStatus(ApplicationStatus.WAITING);
    }

    @Test
    void getApplicationByProjectAndFreelancer_ShouldReturnApplication() {
        // Arrange
        when(applicationRepository.findByProjectAndFreelancer(testProject, testFreelancer))
                .thenReturn(Optional.of(testApplication));

        // Act
        Optional<Application> result = applicationService.getApplicationByProjectAndFreelancer(testProject, testFreelancer);

        // Assert
        assertTrue(result.isPresent());
        assertEquals(testApplication.getId(), result.get().getId());
        verify(applicationRepository).findByProjectAndFreelancer(testProject, testFreelancer);
    }

    @Test
    void deleteApplication_WhenApplicationExists_ShouldDeleteApplication() {
        // Arrange
        when(applicationRepository.existsById(1)).thenReturn(true);
        doNothing().when(applicationRepository).deleteById(1);

        // Act
        applicationService.deleteApplication(1);

        // Assert
        verify(applicationRepository).existsById(1);
        verify(applicationRepository).deleteById(1);
    }

    @Test
    void deleteApplication_WhenApplicationDoesNotExist_ShouldThrowException() {
        // Arrange
        when(applicationRepository.existsById(999)).thenReturn(false);

        // Act & Assert
        Exception exception = assertThrows(RuntimeException.class, () -> {
            applicationService.deleteApplication(999);
        });

        assertEquals("Application not found with ID: 999", exception.getMessage());
        verify(applicationRepository).existsById(999);
        verify(applicationRepository, never()).deleteById(anyInt());
    }

    @Test
    void getApplicationById_WhenApplicationExists_ShouldReturnApplication() {
        // Arrange
        when(applicationRepository.findById(1)).thenReturn(Optional.of(testApplication));

        // Act
        Optional<Application> result = applicationService.getApplicationById(1);

        // Assert
        assertTrue(result.isPresent());
        assertEquals(testApplication.getId(), result.get().getId());
        verify(applicationRepository).findById(1);
    }

    @Test
    void getApplicationById_WhenApplicationDoesNotExist_ShouldReturnEmptyOptional() {
        // Arrange
        when(applicationRepository.findById(999)).thenReturn(Optional.empty());

        // Act
        Optional<Application> result = applicationService.getApplicationById(999);

        // Assert
        assertFalse(result.isPresent());
        verify(applicationRepository).findById(999);
    }

    @Test
    void convertToDTO_ShouldConvertApplicationToDTO() {
        testApplication.setCreated_at(LocalDateTime.of(2026, 11, 26, 22, 30));

        // Act
        ApplicationDTO dto = applicationService.convertToDTO(testApplication);

        // Assert
        assertEquals(testApplication.getId(), dto.getId());
        assertEquals(testApplication.getProject().getTitle(), dto.getProjectTitle());
        assertEquals(testApplication.getProject().getId(), dto.getProject_id());
        assertEquals(testApplication.getCover_letter(), dto.getCover_letter());
        assertEquals(testApplication.getApplicationStatus(), dto.getApplicationStatus());
        assertEquals(testApplication.getFreelancer().getUsername(), dto.getFreelancer());
        // The whole instant, so the browser can pick the Greek calendar day.
        assertEquals(IsoTime.format(testApplication.getCreated_at()), dto.getCreated_at());
    }

    @Test
    void apply_ShouldCreateWaitingApplicationForTheFreelancer() {
        when(projectRepository.findById(1)).thenReturn(Optional.of(testProject));
        when(applicationRepository.existsByProjectAndFreelancer(testProject, testFreelancer)).thenReturn(false);
        when(applicationRepository.saveAndFlush(any(Application.class))).thenAnswer(i -> i.getArgument(0));

        Application result = applicationService.apply(1, testFreelancer, "Hello", "cv/path.pdf");

        assertEquals(ApplicationStatus.WAITING, result.getApplicationStatus());
        assertEquals(testFreelancer, result.getFreelancer());
        assertEquals("cv/path.pdf", result.getCvFilePath());
    }

    @Test
    void apply_WhenProjectNotApproved_ShouldThrowConflict() {
        testProject.setProjectStatus(ProjectStatus.PENDING);
        when(projectRepository.findById(1)).thenReturn(Optional.of(testProject));

        ApiException e = assertThrows(ApiException.class,
                () -> applicationService.apply(1, testFreelancer, "Hello", null));

        assertEquals(ErrorCode.PROJECT_WRONG_STATE, e.getCode());
        verify(applicationRepository, never()).saveAndFlush(any(Application.class));
    }

    @Test
    void apply_WhenAlreadyApplied_ShouldThrowDuplicate() {
        when(projectRepository.findById(1)).thenReturn(Optional.of(testProject));
        when(applicationRepository.existsByProjectAndFreelancer(testProject, testFreelancer)).thenReturn(true);

        ApiException e = assertThrows(ApiException.class,
                () -> applicationService.apply(1, testFreelancer, "Hello", null));

        assertEquals(ErrorCode.APPLICATION_DUPLICATE, e.getCode());
    }

    @Test
    void apply_WhenProjectMissing_ShouldThrowNotFound() {
        when(projectRepository.findById(999)).thenReturn(Optional.empty());

        ApiException e = assertThrows(ApiException.class,
                () -> applicationService.apply(999, testFreelancer, "Hello", null));

        assertEquals(ErrorCode.NOT_FOUND, e.getCode());
    }

    @Test
    void accept_ShouldApproveOneAndRejectOtherWaitingApplications() {
        Application other = new Application();
        other.setId(2);
        other.setProject(testProject);
        other.setFreelancer(new User());
        other.setApplicationStatus(ApplicationStatus.WAITING);
        when(applicationRepository.findById(1)).thenReturn(Optional.of(testApplication));
        when(applicationRepository.findByProject(testProject)).thenReturn(Arrays.asList(testApplication, other));

        Application result = applicationService.accept(1, testClient);

        assertEquals(ApplicationStatus.APPROVED, result.getApplicationStatus());
        assertEquals(ApplicationStatus.REJECTED, other.getApplicationStatus());
        assertEquals(testFreelancer, testProject.getFreelancer());
        verify(stateMachine).transition(testProject, ProjectStatus.IN_PROGRESS, testClient, null);
        verify(projectRepository).saveAndFlush(testProject);
    }

    @Test
    void accept_WhenApplicationAlreadyDecided_ShouldThrowConflict() {
        testApplication.setApplicationStatus(ApplicationStatus.REJECTED);
        when(applicationRepository.findById(1)).thenReturn(Optional.of(testApplication));

        ApiException e = assertThrows(ApiException.class, () -> applicationService.accept(1, testClient));

        assertEquals(ErrorCode.APPLICATION_WRONG_STATE, e.getCode());
        verify(stateMachine, never()).transition(any(), any(), any(), any());
    }

    @Test
    void reject_ShouldMarkApplicationRejected() {
        when(applicationRepository.findById(1)).thenReturn(Optional.of(testApplication));
        when(applicationRepository.save(any(Application.class))).thenAnswer(i -> i.getArgument(0));

        Application result = applicationService.reject(1);

        assertEquals(ApplicationStatus.REJECTED, result.getApplicationStatus());
    }
}
