package dit.hua.gr.backend.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ProjectRepository;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
public class ProjectServiceTest {

    @Mock
    private ProjectRepository projectRepository;

    @InjectMocks
    private ProjectService projectService;

    private Project testProject;
    private User testClient;
    private User testFreelancer;

    @BeforeEach
    void setUp() {
        testClient = new User();
        testClient.setId(1);
        testClient.setUsername("testclient");
        testClient.setEmail("client@test.com");
        testClient.setPassword("password");
        testClient.setRole(Role.CLIENT);
        testClient.setVerified(true);

        testFreelancer = new User();
        testFreelancer.setId(2);
        testFreelancer.setUsername("testfreelancer");
        testFreelancer.setEmail("freelancer@test.com");
        testFreelancer.setPassword("password");
        testFreelancer.setRole(Role.FREELANCER);
        testFreelancer.setVerified(true);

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
    void findAvailableProjects_ShouldReturnApprovedProjects() {
        Project project2 = new Project();
        project2.setId(2);
        project2.setTitle("Available Project");
        project2.setDescription("This is an available project");
        project2.setClient(testClient);
        project2.setProjectStatus(ProjectStatus.APPROVED);

        List<Project> projects = Arrays.asList(project2);
        when(projectRepository.findByProjectStatus(ProjectStatus.APPROVED)).thenReturn(projects);

        List<Project> availableProjects = projectService.findAvailableProjects();

        assertEquals(1, availableProjects.size());
        assertEquals(project2.getId(), availableProjects.get(0).getId());
        assertEquals(ProjectStatus.APPROVED, availableProjects.get(0).getProjectStatus());
    }
}
