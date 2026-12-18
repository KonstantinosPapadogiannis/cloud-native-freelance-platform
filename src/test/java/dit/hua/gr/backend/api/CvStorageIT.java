package dit.hua.gr.backend.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.service.MinioService;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.LocalDateTime;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

/** What happens to the CV object in MinIO when the request around it fails. */
class CvStorageIT extends ApiTestBase {

    @MockitoSpyBean
    MinioService minio;

    @Autowired
    ApplicationRepository applications;

    User client, freelancer;

    @BeforeEach
    void setUp() {
        client = createUser("cv-client", Role.CLIENT, true);
        freelancer = createUser("cv-freelancer", Role.FREELANCER, true);
    }

    /** The database is shared across ITs; other tests count APPROVED projects, so leave none behind. */
    @AfterEach
    void cleanUp() {
        projects.deleteAll(projects.findByClient(client));
    }

    private ResultActions applyWithCv(Project p) throws Exception {
        MockMultipartFile cv = new MockMultipartFile("cv", "resume.pdf", "application/pdf", "%PDF-1.4\n".getBytes());
        return mvc.perform(multipart("/api/projects/" + p.getId() + "/applications")
                .file(cv)
                .param("coverLetter", "Hello")
                .header("Authorization", bearer(tokenFor(freelancer))));
    }

    @Test
    void applyRefusedAfterTheUploadDeletesTheCv() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        AtomicReference<String> uploaded = new AtomicReference<>();
        // The client accepts another freelancer while this CV is still uploading.
        doAnswer(invocation -> {
                    uploaded.set((String) invocation.callRealMethod());
                    Project current = projects.findById(p.getId()).orElseThrow();
                    current.setProjectStatus(ProjectStatus.IN_PROGRESS);
                    projects.save(current);
                    return uploaded.get();
                })
                .when(minio)
                .uploadFile(any(), eq(freelancer.getUsername()), eq(p.getId()));
        long before = applications.count();

        applyWithCv(p)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_WRONG_STATE"));

        assertNotNull(uploaded.get());
        verify(minio).deleteFile(uploaded.get());
        assertEquals(before, applications.count());
    }

    @Test
    void acceptedApplyKeepsTheCv() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);

        applyWithCv(p).andExpect(status().isCreated());

        verify(minio, never()).deleteFile(anyString());
    }

    private Application applicationWithCv(String key) {
        Application a = new Application();
        a.setProject(createProject(client, ProjectStatus.APPROVED));
        a.setFreelancer(freelancer);
        a.setCover_letter("Hello");
        a.setCreated_at(LocalDateTime.now());
        a.setApplicationStatus(ApplicationStatus.WAITING);
        a.setCvFilePath(key);
        return applications.save(a);
    }

    @Test
    void deletingAProjectDeletesTheCvsOfItsApplications() throws Exception {
        Application a = applicationWithCv(freelancer.getUsername() + "/1/resume.pdf");

        mvc.perform(delete("/api/project/" + a.getProject().getId()).header("Authorization", bearer(tokenFor(client))))
                .andExpect(status().isNoContent());

        verify(minio).deleteFile(freelancer.getUsername() + "/1/resume.pdf");
    }

    private ResultActions downloadCv(Application a) throws Exception {
        return mvc.perform(get("/api/application/" + a.getId() + "/download-cv")
                .header("Authorization", bearer(tokenFor(client))));
    }

    @Test
    void downloadOfACvMissingFromStorageIsNotFound() throws Exception {
        Application a = applicationWithCv(freelancer.getUsername() + "/1/gone.pdf");
        doThrow(new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "The stored file is missing"))
                .when(minio)
                .getFile(a.getCvFilePath());

        downloadCv(a)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void downloadOfACvKeyWithoutExtensionIsServedAsBinary() throws Exception {
        Application a = applicationWithCv(freelancer.getUsername() + "/1/cv");

        downloadCv(a)
                .andExpect(status().isOk())
                .andExpect(content().contentType("application/octet-stream"))
                .andExpect(content().string("Test file content"));
    }
}
