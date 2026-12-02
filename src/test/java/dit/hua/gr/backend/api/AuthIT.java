package dit.hua.gr.backend.api;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

class AuthIT extends ApiTestBase {

    private static final AtomicInteger SEQ = new AtomicInteger();
    private static final String PASSWORD = "s3cret-pass";

    private static String name(String base) {
        return base + "_" + SEQ.incrementAndGet();
    }

    private ResultActions register(String username, String email, String password, String role) throws Exception {
        String body = json.writeValueAsString(
                java.util.Map.of("username", username, "email", email, "password", password, "role", role));
        return mvc.perform(
                post("/api/register").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions login(String username, String password) throws Exception {
        String body = json.writeValueAsString(java.util.Map.of("username", username, "password", password));
        return mvc.perform(
                post("/api/login").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void registerAsAdminIsRejected() throws Exception {
        String u = name("evil");
        register(u, u + "@example.test", PASSWORD, "ADMIN")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        assertTrue(users.findByUsername(u).isEmpty());
    }

    @Test
    void registerClientAndFreelancerSucceed() throws Exception {
        for (String role : new String[] {"CLIENT", "FREELANCER"}) {
            String u = name(role.toLowerCase());
            register(u, u + "@example.test", PASSWORD, role)
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.id").isNumber())
                    .andExpect(jsonPath("$.username").value(u))
                    .andExpect(jsonPath("$.role").value(role))
                    .andExpect(jsonPath("$.isVerified").value(false))
                    .andExpect(jsonPath("$.password").doesNotExist())
                    .andExpect(jsonPath("$.token").doesNotExist());
        }
    }

    @Test
    void usernamesThatCannotSitInAPathAreRefused() throws Exception {
        for (String bad : new String[] {"ab/cd", "../x", "a?b", "a%2f", "a#b", " lead", "trail ", "tab\tx"}) {
            register(bad, name("bad") + "@example.test", "secret-pass-1", "CLIENT")
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
        // Names people actually use keep working: Greek letters, spaces, dots, dashes.
        for (String good : new String[] {"Μαρία Κ.", "nikos_dev", "anna-maria"}) {
            String unique = good + SEQ.incrementAndGet();
            register(unique, name("ok") + "@example.test", "secret-pass-1", "CLIENT")
                    .andExpect(status().isCreated());
        }
    }

    @Test
    void emailsLongerThanTheColumnAreRefused() throws Exception {
        String email = "a".repeat(250) + "@example.test";
        register(name("longmail"), email, "secret-pass-1", "CLIENT")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    void duplicateUsernameReturns409UsernameTaken() throws Exception {
        String u = name("dup");
        register(u, u + "@example.test", PASSWORD, "CLIENT").andExpect(status().isCreated());
        register(u, name("other") + "@example.test", PASSWORD, "CLIENT")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));
    }

    @Test
    void usernameThatOnlyLooksDifferentIsTaken() throws Exception {
        String u = name("anna");
        register(u, u + "@example.test", PASSWORD, "CLIENT").andExpect(status().isCreated());

        // A change of case, and a Cyrillic а in place of the Latin a.
        for (String lookalike : new String[] {u.toUpperCase(), "а" + u.substring(1)}) {
            register(lookalike, name("look") + "@example.test", PASSWORD, "CLIENT")
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));
        }
    }

    @Test
    void usernameCannotPassForAnotherAccountsDisplayName() throws Exception {
        int n = SEQ.incrementAndGet();
        User other = createUser("other", Role.CLIENT, true);
        other.setDisplayName("Ζωή Αλεξίου " + n);
        users.save(other);

        register("ΖΩΗ ΑΛΕΞΙΟΥ " + n, name("zoi") + "@example.test", PASSWORD, "CLIENT")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));
    }

    @Test
    void aWordThatMixesAlphabetsIsRefused() throws Exception {
        // A Latin i inside a Greek name.
        register("Μαρiα " + SEQ.incrementAndGet(), name("maria") + "@example.test", PASSWORD, "CLIENT")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("NAME_MIXED_SCRIPTS"));
        // Each word in one alphabet is fine.
        register("Γιώργος Smith " + SEQ.incrementAndGet(), name("giorgos") + "@example.test", PASSWORD, "CLIENT")
                .andExpect(status().isCreated());
    }

    @Test
    void duplicateEmailReturns409EmailTaken() throws Exception {
        String u = name("mail");
        String email = u + "@Example.test";
        register(u, email, PASSWORD, "CLIENT").andExpect(status().isCreated());
        register(name("other"), email.toLowerCase(), PASSWORD, "FREELANCER")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EMAIL_TAKEN"));
    }

    @Test
    void shortPasswordAndBadEmailReturn400WithFieldErrors() throws Exception {
        register(name("bad"), "not-an-email", "short", "CLIENT")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.errors").isArray())
                .andExpect(jsonPath("$.errors[?(@.field == 'password')]").exists())
                .andExpect(jsonPath("$.errors[?(@.field == 'email')]").exists());
    }

    @Test
    void loginUnapprovedReturns403AccountPending() throws Exception {
        String u = name("pending");
        register(u, u + "@example.test", PASSWORD, "CLIENT").andExpect(status().isCreated());
        login(u, PASSWORD)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCOUNT_PENDING"));
    }

    @Test
    void loginWrongPasswordReturns401() throws Exception {
        String u = name("wrongpw");
        register(u, u + "@example.test", PASSWORD, "CLIENT").andExpect(status().isCreated());
        approve(u);
        login(u, "not-the-password")
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        login(name("ghost"), PASSWORD)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
    }

    @Test
    void loginApprovedReturnsTokenWithRoleAndIsVerified() throws Exception {
        String u = name("approved");
        register(u, u + "@example.test", PASSWORD, "FREELANCER").andExpect(status().isCreated());
        approve(u);
        login(u, PASSWORD)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.role").value("FREELANCER"))
                .andExpect(jsonPath("$.isVerified").value(true));
    }

    @Test
    void thePendingPageWaitsWithATicketInsteadOfThePassword() throws Exception {
        String u = name("ticket");
        String body = register(u, u + "@example.test", PASSWORD, "CLIENT")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.pendingTicket").isString())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String ticket = json.readTree(body).get("pendingTicket").asText();
        assertTrue(ticket.length() >= 40, "the ticket is a long random value");

        pendingStatus(ticket).andExpect(status().isNoContent());
        approve(u);
        pendingStatus(ticket)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.role").value("CLIENT"))
                .andExpect(jsonPath("$.isVerified").value(true));

        // Single use, and a guess gets nothing.
        pendingStatus(ticket).andExpect(status().isNotFound());
        pendingStatus("x".repeat(43)).andExpect(status().isNotFound());
    }

    @Test
    void aTicketDiesWithThePasswordItStoodFor() throws Exception {
        String u = name("reset");
        String body = register(u, u + "@example.test", PASSWORD, "CLIENT")
                .andReturn()
                .getResponse()
                .getContentAsString();
        String ticket = json.readTree(body).get("pendingTicket").asText();
        // A password reset or an admin's change bumps the version and ends every way in that came before it.
        User user = users.findByUsername(u).orElseThrow();
        user.setTokenVersion(user.getTokenVersion() + 1);
        users.save(user);
        approve(u);
        pendingStatus(ticket).andExpect(status().isNotFound());
    }

    private ResultActions pendingStatus(String ticket) throws Exception {
        return mvc.perform(post("/api/register/status")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(java.util.Map.of("ticket", ticket))));
    }

    private void approve(String username) {
        User user = users.findByUsername(username).orElseThrow();
        user.setVerified(true);
        users.save(user);
    }
}
