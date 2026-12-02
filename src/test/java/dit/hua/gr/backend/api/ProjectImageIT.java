package dit.hua.gr.backend.api;

import static org.hamcrest.Matchers.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.MinioService;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

class ProjectImageIT extends ApiTestBase {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};

    @MockitoSpyBean
    MinioService minio;

    User admin, client, otherClient, freelancer;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        otherClient = createUser("client2", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
    }

    /** The database is shared across ITs; other tests count APPROVED projects, so leave none behind. */
    @AfterEach
    void cleanUp() {
        projects.deleteAll(projects.findByClient(client));
    }

    private String auth(User u) {
        return bearer(tokenFor(u));
    }

    private MockMultipartFile png() {
        return new MockMultipartFile("image", "cover.png", "image/png", PNG);
    }

    @Test
    void ownerUploadsReplacesAndRemovesImage() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        String first = json.readTree(mvc.perform(multipart("/api/project/" + p.getId() + "/image")
                                .file(png())
                                .header("Authorization", auth(client)))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.imageUrl", startsWith("/api/public/media/img-")))
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("imageUrl")
                .asText();
        mvc.perform(get(first)).andExpect(status().isOk()).andExpect(content().contentType("image/png"));

        // the client's own list carries the url
        mvc.perform(get("/api/project/my-projects").header("Authorization", auth(client)))
                .andExpect(jsonPath("$[0].imageUrl").value(first));

        // replacing deletes the previous object
        mvc.perform(multipart("/api/project/" + p.getId() + "/image")
                        .file(png())
                        .header("Authorization", auth(client)))
                .andExpect(status().isOk());
        verify(minio).deleteFile("public/" + first.substring("/api/public/media/".length()));

        mvc.perform(delete("/api/project/" + p.getId() + "/image").header("Authorization", auth(client)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.imageUrl").value(nullValue()));
    }

    @Test
    void imageIsOwnerOnly() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        mvc.perform(multipart("/api/project/" + p.getId() + "/image")
                        .file(png())
                        .header("Authorization", auth(otherClient)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("NOT_PROJECT_OWNER"));
        mvc.perform(multipart("/api/project/" + p.getId() + "/image")
                        .file(png())
                        .header("Authorization", auth(freelancer)))
                .andExpect(status().isForbidden());
        mvc.perform(multipart("/api/project/" + p.getId() + "/image")
                        .file(png())
                        .header("Authorization", auth(admin)))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/project/" + p.getId() + "/image").header("Authorization", auth(otherClient)))
                .andExpect(status().isForbidden());
        mvc.perform(multipart("/api/project/" + p.getId() + "/image").file(png()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void imageAllowedInEveryStateExceptCompleted() throws Exception {
        for (ProjectStatus s : new ProjectStatus[] {
            ProjectStatus.PENDING, ProjectStatus.APPROVED, ProjectStatus.IN_PROGRESS, ProjectStatus.DENIED
        }) {
            Project p = createProject(client, s);
            mvc.perform(multipart("/api/project/" + p.getId() + "/image")
                            .file(png())
                            .header("Authorization", auth(client)))
                    .andExpect(status().isOk());
        }
        Project done = createProject(client, ProjectStatus.COMPLETED);
        mvc.perform(multipart("/api/project/" + done.getId() + "/image")
                        .file(png())
                        .header("Authorization", auth(client)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_WRONG_STATE"));
        mvc.perform(delete("/api/project/" + done.getId() + "/image").header("Authorization", auth(client)))
                .andExpect(status().isConflict());
    }

    @Test
    void nonImageIsRejected() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        MockMultipartFile fake = new MockMultipartFile("image", "evil.png", "image/png", "<script>".getBytes());
        mvc.perform(multipart("/api/project/" + p.getId() + "/image").file(fake).header("Authorization", auth(client)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_IMAGE"));
    }

    @Test
    void deletingProjectRemovesItsImageObject() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        String url = json.readTree(mvc.perform(multipart("/api/project/" + p.getId() + "/image")
                                .file(png())
                                .header("Authorization", auth(client)))
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("imageUrl")
                .asText();
        mvc.perform(delete("/api/project/" + p.getId()).header("Authorization", auth(client)))
                .andExpect(status().isNoContent());
        verify(minio).deleteFile("public/" + url.substring("/api/public/media/".length()));
    }

    @Test
    void deletingProjectWithoutImageTouchesNoObject() throws Exception {
        Project p = createProject(client, ProjectStatus.PENDING);
        mvc.perform(delete("/api/project/" + p.getId()).header("Authorization", auth(client)))
                .andExpect(status().isNoContent());
        verify(minio, never()).deleteFile(anyString());
    }

    @Test
    void createAndEditStillWorkWithoutImage() throws Exception {
        String body = "{\"title\":\"Site\",\"description\":\"Build a site\",\"budget\":100,\"deadline\":\""
                + java.time.LocalDate.now().plusDays(10) + "\"}";
        String id = json.readTree(mvc.perform(post("/api/project/post")
                                .header("Authorization", auth(client))
                                .contentType("application/json")
                                .content(body))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.imageUrl").value(nullValue()))
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("id")
                .asText();
        mvc.perform(put("/api/project/" + id)
                        .header("Authorization", auth(client))
                        .contentType("application/json")
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.imageUrl").value(nullValue()));
    }
}
