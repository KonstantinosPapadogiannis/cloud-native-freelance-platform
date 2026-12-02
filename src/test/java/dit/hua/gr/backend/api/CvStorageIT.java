package dit.hua.gr.backend.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.service.MinioService;
import dit.hua.gr.backend.support.ApiTestBase;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

/** What happens to the CV object in MinIO when the request around it fails. */
class CvStorageIT extends ApiTestBase {

    @MockitoSpyBean MinioService minio;

    @Autowired ApplicationRepository applications;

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
        MockMultipartFile cv = new MockMultipartFile("cv", "resume.pdf", "application/pdf", new byte[10]);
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
        }).when(minio).uploadFile(any(), eq(freelancer.getUsername()), eq(p.getId()));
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
}
