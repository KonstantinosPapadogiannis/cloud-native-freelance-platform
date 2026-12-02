package dit.hua.gr.backend.api;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import dit.hua.gr.backend.model.*;
import dit.hua.gr.backend.repository.CategoryRepository;
import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.repository.NotificationRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class ProfileReviewPublicIT extends ApiTestBase {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};

    @Autowired
    CategoryRepository categories;

    @Autowired
    NotificationRepository notifications;

    @Autowired
    FreelancerProfileRepository profiles;

    User admin, client, freelancer, other, unverified;
    Category webCat;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
        other = createUser("freelancer2", Role.FREELANCER, true);
        unverified = createUser("pending", Role.FREELANCER, false);
        webCat = categories.save(new Category("web-" + System.nanoTime(), "Web"));
    }

    private ResultActions send(User u, MockHttpServletRequestBuilder b, String body) throws Exception {
        if (u != null) {
            b = b.header("Authorization", bearer(tokenFor(u)));
        }
        if (body != null) {
            b = b.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(b);
    }

    private String profileJson(String name, String category) throws Exception {
        return json.writeValueAsString(Map.of(
                "displayName",
                name,
                "title",
                "Developer",
                "city",
                "Athens",
                "hourlyRate",
                40.0,
                "bio",
                "Hello",
                "skills",
                java.util.List.of("React", "Java"),
                "categories",
                java.util.List.of(category)));
    }

    private void makeProfile(User u, String name) throws Exception {
        send(u, put("/api/me/profile"), profileJson(name, webCat.getSlug())).andExpect(status().isOk());
    }

    // ---- own profile ----

    @Test
    void freelancerSavesAndReadsProfile() throws Exception {
        send(freelancer, put("/api/me/profile"), profileJson("Maria K", webCat.getSlug()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Maria K"))
                .andExpect(jsonPath("$.skills", containsInAnyOrder("Java", "React")))
                .andExpect(jsonPath("$.categories[0]").value(webCat.getSlug()))
                .andExpect(jsonPath("$.reviewCount").value(0))
                .andExpect(jsonPath("$.averageRating").value(nullValue()));
        send(freelancer, get("/api/me/profile"), null).andExpect(status().isOk());
    }

    @Test
    void profileRequiresFreelancerRoleAndAuth() throws Exception {
        send(client, put("/api/me/profile"), profileJson("X", webCat.getSlug()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
        send(null, put("/api/me/profile"), profileJson("X", webCat.getSlug())).andExpect(status().isUnauthorized());
    }

    @Test
    void invalidProfileIsRejected() throws Exception {
        send(freelancer, put("/api/me/profile"), "{\"displayName\":\" \",\"hourlyRate\":-1}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        send(freelancer, put("/api/me/profile"), profileJson("Maria Bad Category", "no-such-category"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    void profileNameCannotPassForAnotherAccount() throws Exception {
        makeProfile(other, "Ελένη Μάρκου");
        send(client, put("/api/me/client-profile"), "{\"displayName\":\"Στέλιος Καραλής\"}")
                .andExpect(status().isOk());

        for (String taken : new String[] {
            "  ελένη   μάρκου ",
            "Ελένη\u200B Μάρκου",
            "Στέλιος Καραλής",
            client.getUsername().toUpperCase()
        }) {
            send(freelancer, put("/api/me/profile"), profileJson(taken, webCat.getSlug()))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
        }
        send(freelancer, put("/api/me/profile"), profileJson("\u200B\u2060", webCat.getSlug()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        send(freelancer, put("/api/me/profile"), profileJson(freelancer.getUsername(), webCat.getSlug()))
                .andExpect(status().isOk());
        send(freelancer, put("/api/me/profile"), profileJson("Δήμητρα\u2060  Λ.", webCat.getSlug()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Δήμητρα Λ."));
    }

    @Test
    void unchangedProfileNameIsKeptEvenIfAnotherAccountUsesIt() throws Exception {
        makeProfile(other, "Πέτρος Ζαχαρίου");
        // a clash from before the check existed
        FreelancerProfile old = new FreelancerProfile();
        old.setUser(freelancer);
        old.setDisplayName("Πέτρος Ζαχαρίου");
        profiles.save(old);

        send(freelancer, put("/api/me/profile"), profileJson("Πέτρος Ζαχαρίου", webCat.getSlug()))
                .andExpect(status().isOk());
        // a change of case alone is a change, so it is checked
        send(freelancer, put("/api/me/profile"), profileJson("ΠΈΤΡΟΣ ΖΑΧΑΡΊΟΥ", webCat.getSlug()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
    }

    @Test
    void finalSigmaDoesNotGetPastTheCheck() throws Exception {
        send(client, put("/api/me/client-profile"), "{\"displayName\":\"Κώστας Δήμου\"}")
                .andExpect(status().isOk());
        makeProfile(other, "Ηλίας Μάνος");

        // LOWER keeps σ and ς apart, so a name compared through LOWER got past with a medial sigma at the end
        send(freelancer, put("/api/me/profile"), profileJson("Κώστασ Δήμου", webCat.getSlug()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
        send(freelancer, put("/api/me/profile"), profileJson("ΗΛΊΑΣ ΜΆΝΟΣ", webCat.getSlug()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
    }

    @Test
    void accentsAndLookalikeLettersDoNotGetPastTheProfileCheck() throws Exception {
        makeProfile(other, "Σοφία Ρήγα");

        for (String taken : new String[] {
            "Σοφια Ρηγα",
            "ΣΟΦΙΑ ΡΗΓΑ",
            // Cyrillic с in place of the Latin c of a username
            client.getUsername().replace('c', 'с')
        }) {
            send(freelancer, put("/api/me/profile"), profileJson(taken, webCat.getSlug()))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
        }
    }

    @Test
    void aProfileNameThatMixesAlphabetsIsRefusedButAnOldOneIsKept() throws Exception {
        // A Cyrillic а inside a Latin word.
        send(freelancer, put("/api/me/profile"), profileJson("Νίκος Pаpas " + freelancer.getId(), webCat.getSlug()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("NAME_MIXED_SCRIPTS"));

        FreelancerProfile old = new FreelancerProfile();
        old.setUser(freelancer);
        old.setDisplayName("Ελένh Β. " + freelancer.getId());
        profiles.save(old);
        send(freelancer, put("/api/me/profile"), profileJson(old.getDisplayName(), webCat.getSlug()))
                .andExpect(status().isOk());
    }

    @Test
    void getProfileBeforeCreatingOneIsConflict() throws Exception {
        send(freelancer, get("/api/me/profile"), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROFILE_REQUIRED"));
    }

    @Test
    void avatarAcceptsImagesOnly() throws Exception {
        makeProfile(freelancer, "Maria Avatar");
        MockMultipartFile png = new MockMultipartFile("image", "me.png", "image/png", PNG);
        String url = json.readTree(mvc.perform(multipart("/api/me/profile/avatar")
                                .file(png)
                                .header("Authorization", bearer(tokenFor(freelancer))))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.avatarUrl", startsWith("/api/public/media/img-")))
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("avatarUrl")
                .asText();
        mvc.perform(get(url)).andExpect(status().isOk()).andExpect(content().contentType("image/png"));

        MockMultipartFile fake = new MockMultipartFile("image", "evil.png", "image/png", "<script>".getBytes());
        mvc.perform(multipart("/api/me/profile/avatar")
                        .file(fake)
                        .header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_IMAGE"));
    }

    @Test
    void mediaRejectsArbitraryKeys() throws Exception {
        mvc.perform(get("/api/public/media/not-an-image.png")).andExpect(status().isNotFound());
        mvc.perform(get("/api/public/media/..%2Fsecret.png")).andExpect(status().is4xxClientError());
    }

    // ---- portfolio ----

    @Test
    void portfolioCrudIsOwnerOnly() throws Exception {
        mvc.perform(multipart("/api/me/portfolio")
                        .param("title", "Shop")
                        .header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROFILE_REQUIRED"));

        makeProfile(freelancer, "Maria Portfolio");
        makeProfile(other, "Nikos Portfolio");
        String created = mvc.perform(multipart("/api/me/portfolio")
                        .file(new MockMultipartFile("image", "a.png", "image/png", PNG))
                        .param("title", "Shop")
                        .param("description", "A shop")
                        .param("tags", "react", "css")
                        .header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tags", hasSize(2)))
                .andReturn()
                .getResponse()
                .getContentAsString();
        int id = json.readTree(created).get("id").asInt();

        send(other, delete("/api/me/portfolio/" + id), null).andExpect(status().isForbidden());
        mvc.perform(multipart("/api/me/portfolio")
                        .param("title", " ")
                        .header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        send(freelancer, delete("/api/me/portfolio/" + id), null).andExpect(status().isNoContent());
        send(freelancer, delete("/api/me/portfolio/" + id), null).andExpect(status().isNotFound());
    }

    // ---- public ----

    @Test
    void publicListShowsOnlyApprovedFreelancersAndLeaksNoPrivateFields() throws Exception {
        makeProfile(freelancer, "Maria Public");
        send(unverified, put("/api/me/profile"), profileJson("Hidden Person", webCat.getSlug()))
                .andExpect(status().isForbidden());

        String body = mvc.perform(get("/api/public/freelancers").param("q", "maria public"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].username").value(freelancer.getUsername()))
                .andReturn()
                .getResponse()
                .getContentAsString();
        org.junit.jupiter.api.Assertions.assertFalse(body.contains("@example.test"), "email leaked");
        org.junit.jupiter.api.Assertions.assertFalse(body.toLowerCase().contains("password"), "password leaked");

        mvc.perform(get("/api/public/freelancers")
                        .param("category", webCat.getSlug())
                        .param("city", "athens")
                        .param("q", "maria public"))
                .andExpect(jsonPath("$.total").value(1));
        mvc.perform(get("/api/public/freelancers").param("category", "other").param("q", "maria public"))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/public/freelancers").param("q", "react").param("category", webCat.getSlug()))
                .andExpect(jsonPath("$.total", greaterThanOrEqualTo(1)));
    }

    @Test
    void publicListRejectsBadPaging() throws Exception {
        mvc.perform(get("/api/public/freelancers").param("size", "0"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mvc.perform(get("/api/public/freelancers").param("size", "500")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/public/freelancers").param("page", "-1")).andExpect(status().isBadRequest());
    }

    @Test
    void publicDetailNeedsProfileAndApproval() throws Exception {
        makeProfile(freelancer, "Maria Detail");
        mvc.perform(get("/api/public/freelancers/" + freelancer.getUsername()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bio").value("Hello"))
                .andExpect(jsonPath("$.portfolio", hasSize(0)))
                .andExpect(jsonPath("$.reviews", hasSize(0)));
        mvc.perform(get("/api/public/freelancers/" + other.getUsername())).andExpect(status().isNotFound());
        mvc.perform(get("/api/public/freelancers/nobody")).andExpect(status().isNotFound());
    }

    @Test
    void publicCategoriesRecentPortfolioAndStats() throws Exception {
        makeProfile(freelancer, "Maria Stats");
        mvc.perform(multipart("/api/me/portfolio")
                        .param("title", "Recent work")
                        .header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/public/categories"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.slug=='" + webCat.getSlug() + "')].freelancerCount")
                        .value(1));
        mvc.perform(get("/api/public/portfolio/recent").param("size", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].title").value("Recent work"))
                .andExpect(jsonPath("$[0].freelancerUsername").value(freelancer.getUsername()))
                .andExpect(jsonPath("$[0].freelancerTitle").value("Developer"))
                .andExpect(jsonPath("$[0].freelancerAvatarUrl").value(nullValue()));
        mvc.perform(get("/api/public/portfolio/recent").param("size", "99")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/public/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.freelancers", greaterThanOrEqualTo(1)));
    }

    @Test
    void publicFreelancerCardHasCoverImageOfNewestPortfolioItem() throws Exception {
        makeProfile(freelancer, "Maria Cover");
        mvc.perform(get("/api/public/freelancers").param("q", "maria cover"))
                .andExpect(jsonPath("$.items[0].coverImageUrl").value(nullValue()));
        mvc.perform(multipart("/api/me/portfolio")
                        .file(new MockMultipartFile("image", "a.png", "image/png", PNG))
                        .param("title", "Cover work")
                        .header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/public/freelancers").param("q", "maria cover"))
                .andExpect(jsonPath("$.items[0].coverImageUrl", startsWith("/api/public/media/img-")));
    }

    @Test
    void publicProjectsListsOnlyApprovedAndHidesClient() throws Exception {
        Project approved = createProject(client, ProjectStatus.APPROVED);
        createProject(client, ProjectStatus.PENDING);
        createProject(client, ProjectStatus.IN_PROGRESS);
        String body = mvc.perform(get("/api/public/projects").param("size", "50"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id==" + approved.getId() + ")].title")
                        .value("Test project"))
                .andExpect(jsonPath("$.items[*].projectStatus").doesNotExist())
                .andReturn()
                .getResponse()
                .getContentAsString();
        org.junit.jupiter.api.Assertions.assertFalse(body.contains("clientUsername"), "client leaked");
        org.junit.jupiter.api.Assertions.assertFalse(body.contains(client.getUsername()), "client name leaked");
        mvc.perform(get("/api/public/projects").param("size", "50"))
                .andExpect(jsonPath("$.total")
                        .value(projects.findByProjectStatus(ProjectStatus.APPROVED)
                                .size()));
    }

    @Test
    void publicProjectsRejectsInvalidSize() throws Exception {
        mvc.perform(get("/api/public/projects").param("size", "0"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mvc.perform(get("/api/public/projects").param("page", "-1")).andExpect(status().isBadRequest());
    }

    // ---- reviews ----

    private Project completed() {
        Project p = createProject(client, ProjectStatus.COMPLETED);
        p.setFreelancer(freelancer);
        return projects.save(p);
    }

    private static String review(int rating) {
        return "{\"rating\":" + rating + ",\"comment\":\"Great\"}";
    }

    @Test
    void recentReviewsListsWrittenReviewsOfApprovedFreelancersWithoutPrivateFields() throws Exception {
        makeProfile(freelancer, "Maria Reviewed");
        Project p = completed();
        send(client, post("/api/projects/" + p.getId() + "/reviews"), review(5)).andExpect(status().isCreated());
        String body = mvc.perform(get("/api/public/reviews/recent").param("size", "24"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].comment").value("Great"))
                .andExpect(jsonPath("$[0].freelancerName").value("Maria Reviewed"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        org.junit.jupiter.api.Assertions.assertFalse(body.contains("\"projectId\""), "project leaked");
        org.junit.jupiter.api.Assertions.assertFalse(body.contains("\"authorUsername\""), "author field leaked");
        mvc.perform(get("/api/public/reviews/recent").param("size", "0")).andExpect(status().isBadRequest());
    }

    @Test
    void reviewRequiresCompletedProject() throws Exception {
        Project p = createProject(client, ProjectStatus.IN_PROGRESS);
        p.setFreelancer(freelancer);
        projects.save(p);
        send(client, post("/api/projects/" + p.getId() + "/reviews"), review(5))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_WRONG_STATE"));
    }

    @Test
    void bothSidesReviewOnceAndTargetIsNotified() throws Exception {
        makeProfile(freelancer, "Maria Both Sides");
        Project p = completed();
        String url = "/api/projects/" + p.getId() + "/reviews";
        send(client, post(url), review(5))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.targetUsername").value(freelancer.getUsername()))
                .andExpect(jsonPath("$.rating").value(5));
        send(client, post(url), review(4))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("REVIEW_DUPLICATE"));
        send(freelancer, post(url), review(3))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.targetUsername").value(client.getUsername()));

        org.junit.jupiter.api.Assertions.assertTrue(notifications.findAll().stream()
                .anyMatch(n -> n.getType() == NotificationType.REVIEW_RECEIVED
                        && n.getUser().getId().equals(freelancer.getId())));

        send(client, get(url), null).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(2)));
        send(freelancer, get("/api/me/reviews"), null).andExpect(jsonPath("$", hasSize(1)));

        mvc.perform(get("/api/public/freelancers/" + freelancer.getUsername()))
                .andExpect(jsonPath("$.averageRating").value(5.0))
                .andExpect(jsonPath("$.reviewCount").value(1))
                .andExpect(jsonPath("$.reviews[0].comment").value("Great"))
                .andExpect(jsonPath("$.reviews[0].projectId").doesNotExist())
                .andExpect(jsonPath("$.reviews[0].projectTitle").doesNotExist())
                .andExpect(jsonPath("$.reviews[0].authorUsername").doesNotExist());
    }

    @Test
    void reviewIsRestrictedToParticipantsAndValidRatings() throws Exception {
        Project p = completed();
        String url = "/api/projects/" + p.getId() + "/reviews";
        send(other, post(url), review(5)).andExpect(status().isForbidden());
        send(admin, post(url), review(5)).andExpect(status().isForbidden());
        send(null, post(url), review(5)).andExpect(status().isUnauthorized());
        send(other, get(url), null).andExpect(status().isForbidden());
        send(client, post(url), review(6))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        send(client, post(url), review(0)).andExpect(status().isBadRequest());
        send(client, post("/api/projects/999999/reviews"), review(5)).andExpect(status().isForbidden());
    }

    // ---- stats ----

    @Test
    void statsAreRoleScoped() throws Exception {
        completed();
        send(admin, get("/api/admin/stats"), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.projectsByStatus.COMPLETED", greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.pendingUsers", greaterThanOrEqualTo(1)));
        send(client, get("/api/admin/stats"), null).andExpect(status().isForbidden());
        send(null, get("/api/admin/stats"), null).andExpect(status().isUnauthorized());

        send(freelancer, get("/api/freelancer/stats"), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.completedProjects").value(1))
                .andExpect(jsonPath("$.totalEarnings").value(100.0))
                .andExpect(jsonPath("$.successRate").value(nullValue()));
        send(client, get("/api/freelancer/stats"), null).andExpect(status().isForbidden());
    }
}
