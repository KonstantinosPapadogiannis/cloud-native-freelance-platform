package dit.hua.gr.backend.service;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ProjectRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class ProjectServiceTest {

    @Mock
    private ProjectRepository projectRepository;

    @Mock
    private UserService userService;

    @InjectMocks
    private ProjectService projectService;

    private Project testProject;
    private User testClient;
    private User testFreelancer;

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
        testProject.setProjectStatus(ProjectStatus.PENDING);
    }

    @Test
    void findAllProjects_ShouldReturnAllProjects() {
        // Arrange
        Project project2 = new Project();
        project2.setId(2);
        project2.setTitle("Another Test Project");
        project2.setDescription("This is another test project");
        project2.setClient(testClient);
        project2.setProjectStatus(ProjectStatus.APPROVED);

        List<Project> projects = Arrays.asList(testProject, project2);
        when(projectRepository.findAllProjects()).thenReturn(projects);

        // Act
        List<Project> foundProjects = projectService.findAllProjects();

        // Assert
        assertEquals(2, foundProjects.size());
        assertEquals(testProject.getId(), foundProjects.get(0).getId());
        assertEquals(project2.getId(), foundProjects.get(1).getId());
        verify(projectRepository).findAllProjects();
    }

    @Test
    void findProjectsByFreelancer_WhenFreelancerExists_ShouldReturnProjects() {
        // Arrange
        Project project2 = new Project();
        project2.setId(2);
        project2.setTitle("Freelancer Project");
        project2.setDescription("This is a freelancer project");
        project2.setClient(testClient);
        project2.setFreelancer(testFreelancer);
        project2.setProjectStatus(ProjectStatus.IN_PROGRESS);

        List<Project> projects = Arrays.asList(project2);
        when(userService.findUserByUsername("testfreelancer")).thenReturn(Optional.of(testFreelancer));
        when(projectRepository.findProjectsByFreelancer(testFreelancer)).thenReturn(projects);

        // Act
        List<Project> foundProjects = projectService.findProjectsByFreelancer("testfreelancer");

        // Assert
        assertEquals(1, foundProjects.size());
        assertEquals(project2.getId(), foundProjects.get(0).getId());
        verify(userService).findUserByUsername("testfreelancer");
        verify(projectRepository).findProjectsByFreelancer(testFreelancer);
    }

    @Test
    void findProjectsByFreelancer_WhenFreelancerDoesNotExist_ShouldThrowException() {
        // Arrange
        when(userService.findUserByUsername("nonexistent")).thenReturn(Optional.empty());

        // Act & Assert
        Exception exception = assertThrows(RuntimeException.class, () -> {
            projectService.findProjectsByFreelancer("nonexistent");
        });

        assertEquals("Freelancer not found with username: nonexistent", exception.getMessage());
        verify(userService).findUserByUsername("nonexistent");
        verify(projectRepository, never()).findProjectsByFreelancer(any(User.class));
    }

    @Test
    void findProjectsByClient_ShouldReturnClientProjects() {
        // Arrange
        Project project2 = new Project();
        project2.setId(2);
        project2.setTitle("Client Project");
        project2.setDescription("This is a client project");
        project2.setClient(testClient);
        project2.setProjectStatus(ProjectStatus.APPROVED);

        List<Project> projects = Arrays.asList(testProject, project2);
        when(projectRepository.findByClient(testClient)).thenReturn(projects);

        // Act
        List<Project> foundProjects = projectService.findProjectsByClient(testClient);

        // Assert
        assertEquals(2, foundProjects.size());
        assertEquals(testProject.getId(), foundProjects.get(0).getId());
        assertEquals(project2.getId(), foundProjects.get(1).getId());
        verify(projectRepository).findByClient(testClient);
    }





    @Test
    void findAvailableProjects_ShouldReturnApprovedProjects() {
        // Arrange
        Project project2 = new Project();
        project2.setId(2);
        project2.setTitle("Available Project");
        project2.setDescription("This is an available project");
        project2.setClient(testClient);
        project2.setProjectStatus(ProjectStatus.APPROVED);

        List<Project> projects = Arrays.asList(project2);
        when(projectRepository.findByProjectStatus(ProjectStatus.APPROVED)).thenReturn(projects);

        // Act
        List<Project> availableProjects = projectService.findAvailableProjects();

        // Assert
        assertEquals(1, availableProjects.size());
        assertEquals(project2.getId(), availableProjects.get(0).getId());
        assertEquals(ProjectStatus.APPROVED, availableProjects.get(0).getProjectStatus());
        verify(projectRepository).findByProjectStatus(ProjectStatus.APPROVED);
    }




} 