package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.LocalDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Stored objects are removed only after the transaction that deletes their rows has committed. */
class ProjectDeleteStorageIT extends ApiTestBase {

    private static final String IMAGE = "public/img-delete-test.png";
    private static final String CV = "freelancer/1/cv-delete-test.pdf";

    @MockitoSpyBean
    MinioService minio;

    @Autowired
    ProjectService projectService;

    @Autowired
    ApplicationRepository applications;

    @Autowired
    PlatformTransactionManager transactions;

    User admin;
    Project project;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        User client = createUser("client", Role.CLIENT, true);
        User freelancer = createUser("freelancer", Role.FREELANCER, true);
        project = createProject(client, ProjectStatus.PENDING);
        project.setImageKey(IMAGE);
        project = projects.save(project);
        Application application = new Application();
        application.setProject(project);
        application.setFreelancer(freelancer);
        application.setApplicationStatus(ApplicationStatus.WAITING);
        application.setCover_letter("Hello");
        application.setCreated_at(LocalDateTime.now());
        application.setCvFilePath(CV);
        applications.save(application);
    }

    @Test
    void aRolledBackDeleteKeepsTheStoredObjects() {
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            projectService.delete(project.getId(), admin);
            status.setRollbackOnly();
        });

        assertThat(projects.findById(project.getId())).isPresent();
        verify(minio, never()).deleteQuietly(anyString());
    }

    @Test
    void aCommittedDeleteRemovesTheCoverAndEveryCv() {
        projectService.delete(project.getId(), admin);

        assertThat(projects.findById(project.getId())).isEmpty();
        verify(minio).deleteQuietly(IMAGE);
        verify(minio).deleteQuietly(CV);
    }
}
