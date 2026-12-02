package dit.hua.gr.backend.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.FreelancerProfile;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.repository.NotificationRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class AdminUserIT extends ApiTestBase {

    @Autowired
    PasswordEncoder encoder;

    @Autowired
    NotificationRepository notifications;

    @Autowired
    ApplicationRepository applications;

    @Autowired
    FreelancerProfileRepository profiles;

    User admin, client, freelancer;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, false);
    }

    private ResultActions send(User u, MockHttpServletRequestBuilder b, String body) throws Exception {
        b = b.header("Authorization", bearer(tokenFor(u)));
        if (body != null) {
            b = b.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(b);
    }

    private static String body(String username, String email, String password, String role) {
        return "{\"username\":\"" + username + "\",\"email\":\"" + email + "\","
                + (password == null ? "" : "\"password\":\"" + password + "\",")
                + "\"role\":\"" + role + "\"}";
    }

    @Test
    void createUserHashesPasswordAndUserCanLogin() throws Exception {
        send(admin, post("/api/user"), body("created-by-admin", "cba@example.test", "secret-pass-1", "CLIENT"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(jsonPath("$.createdAt").exists());
        User saved = users.findByUsername("created-by-admin").orElseThrow();
        assertTrue(saved.getPassword().startsWith("$2"), "password must be bcrypt-hashed");
        saved.setVerified(true);
        users.save(saved);
        mvc.perform(post("/api/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"created-by-admin\",\"password\":\"secret-pass-1\"}"))
                .andExpect(status().isOk());
    }

    @Test
    void updateUserWithoutPasswordKeepsHash() throws Exception {
        String before = users.findById(client.getId()).orElseThrow().getPassword();
        send(admin, put("/api/user/" + client.getId()), body(client.getUsername(), "new@example.test", null, "CLIENT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("new@example.test"))
                .andExpect(jsonPath("$.password").doesNotExist());
        assertEquals(before, users.findById(client.getId()).orElseThrow().getPassword());
    }

    @Test
    void updateUserWithPasswordRehashes() throws Exception {
        send(
                        admin,
                        put("/api/user/" + client.getId()),
                        body(client.getUsername(), client.getEmail(), "another-pass-9", "CLIENT"))
                .andExpect(status().isOk());
        String after = users.findById(client.getId()).orElseThrow().getPassword();
        assertTrue(encoder.matches("another-pass-9", after));
    }

    private int withToken(String token) throws Exception {
        return mvc.perform(get("/api/notifications").header("Authorization", bearer(token)))
                .andReturn()
                .getResponse()
                .getStatus();
    }

    @Test
    void adminChangeOfPasswordOrRoleEndsTheUsersSessions() throws Exception {
        String token = tokenFor(client);
        assertEquals(200, withToken(token));
        send(
                        admin,
                        put("/api/user/" + client.getId()),
                        body(client.getUsername(), client.getEmail(), "another-pass-9", "CLIENT"))
                .andExpect(status().isOk());
        assertEquals(401, withToken(token));

        String freelancerToken = tokenFor(freelancer);
        send(
                        admin,
                        put("/api/user/" + freelancer.getId()),
                        body(freelancer.getUsername(), freelancer.getEmail(), null, "CLIENT"))
                .andExpect(status().isOk());
        assertEquals(401, withToken(freelancerToken));
    }

    @Test
    void adminChangeOfEmailAloneKeepsTheUsersSessions() throws Exception {
        String token = tokenFor(client);
        send(
                        admin,
                        put("/api/user/" + client.getId()),
                        body(client.getUsername(), "moved@example.test", null, "CLIENT"))
                .andExpect(status().isOk());
        assertEquals(200, withToken(token));
    }

    @Test
    void adminCannotGiveAUsernameThatPassesForAnotherAccount() throws Exception {
        FreelancerProfile profile = new FreelancerProfile();
        profile.setUser(freelancer);
        profile.setDisplayName("Ρένα Σταύρου " + freelancer.getId());
        profiles.save(profile);
        String mail = "lookalike-" + client.getId();

        for (String taken : new String[] {client.getUsername().toUpperCase(), "ΡΕΝΑ ΣΤΑΥΡΟΥ " + freelancer.getId()}) {
            send(admin, post("/api/user"), body(taken, mail + "@example.test", "secret-pass-1", "CLIENT"))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));
        }
        // A Cyrillic а in place of the Latin a of the admin's username.
        send(
                        admin,
                        put("/api/user/" + client.getId()),
                        body(admin.getUsername().replace('a', 'а'), client.getEmail(), null, "CLIENT"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));
    }

    @Test
    void anOldClashDoesNotStopTheAdminFromEditingTheAccount() throws Exception {
        // A profile name from before the check that reads the same as the client's username.
        FreelancerProfile profile = new FreelancerProfile();
        profile.setUser(freelancer);
        profile.setDisplayName(client.getUsername().toUpperCase());
        profiles.save(profile);

        send(
                        admin,
                        put("/api/user/" + client.getId()),
                        body(client.getUsername(), "old-clash-" + client.getId() + "@example.test", null, "CLIENT"))
                .andExpect(status().isOk());
    }

    @Test
    void adminCannotGiveAUsernameThatMixesAlphabets() throws Exception {
        send(
                        admin,
                        post("/api/user"),
                        body(
                                "Μαρiα " + client.getId(),
                                "mixed-" + client.getId() + "@example.test",
                                "secret-pass-1",
                                "CLIENT"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("NAME_MIXED_SCRIPTS"));

        // A username from before the rule stays as it is when the admin edits the account.
        client.setUsername("Νίκοs " + client.getId());
        users.save(client);
        send(
                        admin,
                        put("/api/user/" + client.getId()),
                        body(client.getUsername(), "kept-" + client.getId() + "@example.test", null, "CLIENT"))
                .andExpect(status().isOk());
    }

    @Test
    void getUserByIdNeverReturnsPassword() throws Exception {
        send(admin, get("/api/user/" + client.getId()), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(client.getUsername()))
                .andExpect(jsonPath("$.password").doesNotExist());
    }

    @Test
    void getUnknownUsernameReturns404NotEmptyDto() throws Exception {
        send(admin, get("/api/user/username/nobody-here"), null)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void verifyWithoutReasonReturns400ReasonRequired() throws Exception {
        send(admin, put("/api/user/" + freelancer.getUsername() + "/verify"), "{\"verified\":true}")
                .andExpect(status().isBadRequest());
    }

    @Test
    void verifyAsNonAdminReturns403() throws Exception {
        send(client, put("/api/user/" + freelancer.getUsername() + "/verify"), "{\"verified\":true,\"reason\":\"ok\"}")
                .andExpect(status().isForbidden());
    }

    @Test
    void verifyTogglesIsVerifiedAndStoresReason() throws Exception {
        send(
                        admin,
                        put("/api/user/" + freelancer.getUsername() + "/verify"),
                        "{\"verified\":true,\"reason\":\"Documents checked\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isVerified").value(true))
                .andExpect(jsonPath("$.password").doesNotExist());
        User u = users.findById(freelancer.getId()).orElseThrow();
        assertTrue(u.isVerified());
        assertEquals("Documents checked", u.getVerificationReason());
        send(
                        admin,
                        put("/api/user/" + freelancer.getUsername() + "/verify"),
                        "{\"verified\":false,\"reason\":\"Revoked\"}")
                .andExpect(status().isOk());
        assertFalse(users.findById(freelancer.getId()).orElseThrow().isVerified());
    }

    @Test
    void deleteUserWithInProgressProjectReturns409() throws Exception {
        var p = createProject(client, ProjectStatus.IN_PROGRESS);
        send(admin, delete("/api/user/" + client.getId()), null).andExpect(status().isConflict());
        assertTrue(users.existsById(client.getId()));
        assertTrue(projects.existsById(p.getId()));
    }

    @Test
    void deletingAClientWithCompletedProjectsIsRefused() throws Exception {
        var done = createProject(client, ProjectStatus.COMPLETED);

        send(admin, delete("/api/user/" + client.getId()), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USER_IN_USE"));
        assertTrue(users.existsById(client.getId()));
        assertTrue(projects.existsById(done.getId()));
    }

    @Test
    void deleteUserWithOtherProjectsDoesNotReturn500() throws Exception {
        createProject(client, ProjectStatus.APPROVED);
        send(admin, delete("/api/user/" + client.getId()), null).andExpect(status().isNoContent());
        assertFalse(users.existsById(client.getId()));
    }

    @Test
    void deleteApprovedUserRemovesOnlyTheirNotifications() throws Exception {
        verify(freelancer);
        verify(client);

        send(admin, delete("/api/user/" + freelancer.getId()), null).andExpect(status().isNoContent());

        assertFalse(users.existsById(freelancer.getId()));
        assertTrue(notifications.findByUserOrderByTimestampDesc(freelancer).isEmpty());
        assertEquals(1, notifications.findByUserOrderByTimestampDesc(client).size());
    }

    @Test
    void deletingAFreelancerWithAnAcceptedApplicationAndCompletedWorkIsRefused() throws Exception {
        verify(freelancer);
        var done = createProject(client, ProjectStatus.COMPLETED);
        done.setFreelancer(freelancer);
        projects.save(done);
        var application = new Application();
        application.setProject(done);
        application.setFreelancer(freelancer);
        applications.save(application);

        send(admin, delete("/api/user/" + freelancer.getId()), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USER_IN_USE"));
        assertTrue(users.existsById(freelancer.getId()));
        assertTrue(applications.existsById(application.getId()));
    }

    @Test
    void refusedDeleteKeepsTheNotifications() throws Exception {
        verify(freelancer);
        var done = createProject(client, ProjectStatus.COMPLETED);
        done.setFreelancer(freelancer);
        projects.save(done);

        send(admin, delete("/api/user/" + freelancer.getId()), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USER_IN_USE"));

        assertTrue(users.existsById(freelancer.getId()));
        assertTrue(projects.existsById(done.getId()));
        assertEquals(1, notifications.findByUserOrderByTimestampDesc(freelancer).size());
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"demote", "delete", "revoke"})
    void adminCannotLockThemselvesOut(String action) throws Exception {
        var request = switch (action) {
            case "demote" -> put("/api/user/" + admin.getId());
            case "delete" -> delete("/api/user/" + admin.getId());
            default -> put("/api/user/" + admin.getUsername() + "/verify");
        };
        String payload = switch (action) {
            case "demote" -> body(admin.getUsername(), admin.getEmail(), null, "CLIENT");
            case "delete" -> null;
            default -> "{\"verified\":false,\"reason\":\"test\"}";
        };

        send(admin, request, payload)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SELF_LOCKOUT"));

        User after = users.findById(admin.getId()).orElseThrow();
        assertEquals(Role.ADMIN, after.getRole());
        assertTrue(after.isVerified());
    }

    @Test
    void adminCanStillEditTheirOwnEmail() throws Exception {
        send(admin, put("/api/user/" + admin.getId()), body(admin.getUsername(), "me-new@example.test", null, "ADMIN"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("me-new@example.test"));
    }

    @Test
    void adminCanDemoteAnotherAdmin() throws Exception {
        User second = createUser("admin2", Role.ADMIN, true);

        send(admin, put("/api/user/" + second.getId()), body(second.getUsername(), second.getEmail(), null, "CLIENT"))
                .andExpect(status().isOk());

        assertEquals(Role.CLIENT, users.findById(second.getId()).orElseThrow().getRole());
    }

    private void verify(User u) throws Exception {
        send(admin, put("/api/user/" + u.getUsername() + "/verify"), "{\"verified\":true,\"reason\":\"ok\"}")
                .andExpect(status().isOk());
    }
}
