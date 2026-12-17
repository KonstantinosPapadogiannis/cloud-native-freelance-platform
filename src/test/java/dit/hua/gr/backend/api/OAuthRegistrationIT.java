package dit.hua.gr.backend.api;

import static dit.hua.gr.backend.oauth.OAuthCookies.TICKET;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.ExternalIdentity;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.NotificationRepository;
import dit.hua.gr.backend.support.FakeOAuthProvider.Account;
import dit.hua.gr.backend.support.OAuthTestBase;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

@TestPropertySource(properties = "app.voice.allowed-users=listed-voice")
class OAuthRegistrationIT extends OAuthTestBase {

    @Autowired
    private NotificationRepository notifications;

    /** An unknown identity that has reached the sign-up form. */
    private Cookie form(String provider, Account account) throws Exception {
        return ticket(exchange(ticketFor(provider, account))
                .andExpect(status().isOk())
                .andReturn());
    }

    private Cookie googleForm(String email) throws Exception {
        return form("google", google(unique("sub"), email, true));
    }

    private ResultActions register(Cookie cookie, String username, String role, String email) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("username", username);
        body.put("role", role);
        if (email != null) {
            body.put("email", email);
        }
        return mvc.perform(post("/api/oauth/register")
                .cookie(cookie)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body)));
    }

    private User saved(String username) {
        return users.findByUsername(username).orElseThrow();
    }

    private static String address() {
        return unique("mail") + "@example.test";
    }

    @Test
    void aNameThatHasVoiceCannotBeTakenThroughAProvider() throws Exception {
        register(googleForm(address()), "listed-voice", "CLIENT", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));

        assertThat(users.findByUsername("listed-voice")).isEmpty();
    }

    @Test
    void verifiedEmailIsLockedAndMarkedVerified() throws Exception {
        String email = address();
        String username = unique("anna");

        register(googleForm(email), username, "CLIENT", "someone.else@example.test")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value(username))
                .andExpect(jsonPath("$.role").value("CLIENT"))
                .andExpect(jsonPath("$.isVerified").value(false))
                .andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(cookie().maxAge("eh_oauth_ticket", 0));

        User user = saved(username);
        assertThat(user.getEmail()).isEqualTo(email);
        assertThat(user.isEmailVerified()).isTrue();
        assertThat(user.getPassword()).isNull();
        assertThat(identities.findByUserIdOrderByCreatedAt(user.getId()))
                .extracting(ExternalIdentity::getProvider)
                .containsExactly(SessionMethod.GOOGLE);
    }

    @Test
    void microsoftEmailCanBeChangedAndStaysUnverified() throws Exception {
        String chosen = address();
        String username = unique("nikos");

        register(form("microsoft", microsoft(unique("oid"), address())), username, "FREELANCER", chosen)
                .andExpect(status().isCreated());

        assertThat(saved(username).getEmail()).isEqualTo(chosen);
        assertThat(saved(username).isEmailVerified()).isFalse();
    }

    @Test
    void missingProviderEmailMustBeTyped() throws Exception {
        Account noEmail = new Account(Map.of("sub", unique("sub")), null, null, false);
        Cookie cookie = form("google", noEmail);
        String username = unique("typed");

        register(cookie, username, "CLIENT", null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        register(cookie, username, "CLIENT", "not-an-address")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        register(cookie, username, "CLIENT", address()).andExpect(status().isCreated());
    }

    @Test
    void takenUsernameKeepsTheTicket() throws Exception {
        User existing = createUser("taken", Role.CLIENT, true);
        Cookie cookie = googleForm(address());

        register(cookie, existing.getUsername(), "CLIENT", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));
        register(cookie, "ab", "CLIENT", null).andExpect(status().isBadRequest());
        register(cookie, unique("free"), "CLIENT", null).andExpect(status().isCreated());
    }

    @Test
    void usernameThatOnlyLooksDifferentIsTaken() throws Exception {
        User existing = createUser("taken", Role.CLIENT, true);
        Cookie cookie = googleForm(address());

        // A change of case, and a Cyrillic а in place of the Latin a.
        for (String lookalike : new String[] {
            existing.getUsername().toUpperCase(), existing.getUsername().replace('a', 'а')
        }) {
            register(cookie, lookalike, "CLIENT", null)
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));
        }
        register(cookie, unique("free"), "CLIENT", null).andExpect(status().isCreated());
    }

    @Test
    void aWordThatMixesAlphabetsIsRefused() throws Exception {
        Cookie cookie = googleForm(address());

        // A Latin i inside a Greek name.
        register(cookie, unique("Μαρiα"), "CLIENT", null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("NAME_MIXED_SCRIPTS"));
    }

    @Test
    void takenEmailIsRefused() throws Exception {
        User existing = createUser("holder", Role.CLIENT, true);
        Cookie cookie = form("microsoft", microsoft(unique("oid"), address()));
        String username = unique("second");

        register(cookie, username, "CLIENT", existing.getEmail().toUpperCase())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EMAIL_TAKEN"));
        assertThat(users.findByUsername(username)).isEmpty();
    }

    @Test
    void aLockedEmailTakenMeanwhileIsRefused() throws Exception {
        String email = address();
        Cookie cookie = googleForm(email);
        User existing = createUser("faster", Role.CLIENT, true);
        existing.setEmail(email);
        users.save(existing);

        register(cookie, unique("late"), "CLIENT", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EMAIL_TAKEN"));
    }

    @Test
    void adminRoleIsRefused() throws Exception {
        String username = unique("sneaky");

        register(googleForm(address()), username, "ADMIN", null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        assertThat(users.findByUsername(username)).isEmpty();
    }

    @Test
    void newAccountAwaitsApprovalAndNotifiesAdmins() throws Exception {
        User admin = createUser("boss", Role.ADMIN, true);
        String subject = unique("sub");
        String email = address();
        String username = unique("fresh");
        register(form("google", google(subject, email, true)), username, "FREELANCER", null)
                .andExpect(status().isCreated());

        assertThat(notifications.findByUserOrderByTimestampDesc(admin))
                .extracting(n -> n.getType())
                .contains(NotificationType.USER_REGISTERED);
        exchange(ticketFor("google", google(subject, email, true)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCOUNT_PENDING"));

        User user = saved(username);
        user.setVerified(true);
        users.save(user);
        exchange(ticketFor("google", google(subject, email, true)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SIGNED_IN"))
                .andExpect(jsonPath("$.role").value("FREELANCER"));
    }

    @Test
    void secondSubmitIsRefused() throws Exception {
        Cookie cookie = googleForm(address());
        register(cookie, unique("first"), "CLIENT", null).andExpect(status().isCreated());
        long count = users.count();

        register(cookie, unique("again"), "CLIENT", null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("OAUTH_FLOW_EXPIRED"));
        assertThat(users.count()).isEqualTo(count);
    }

    @Test
    void anIdentityRegisteredMeanwhileIsRefused() throws Exception {
        String subject = unique("sub");
        Cookie one = form("google", google(subject, address(), true));
        Cookie two = form("google", google(subject, address(), true));
        register(one, unique("winner"), "CLIENT", null).andExpect(status().isCreated());

        register(two, unique("loser"), "CLIENT", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("OAUTH_IDENTITY_IN_USE"));
    }

    @Test
    void formTicketExpiresAfter15Minutes() throws Exception {
        Cookie cookie = googleForm(address());
        clock.advance(Duration.ofMinutes(15).plusSeconds(1));

        register(cookie, unique("late"), "CLIENT", null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("OAUTH_FLOW_EXPIRED"));
    }

    @Test
    void theBrowserCanDropItsSignUpTicket() throws Exception {
        Cookie cookie = googleForm(address());

        for (Cookie[] sent : new Cookie[][] {{cookie}, {new Cookie("other", "value")}}) {
            mvc.perform(delete("/api/oauth/session").cookie(sent))
                    .andExpect(status().isNoContent())
                    .andExpect(cookie().value(TICKET, ""))
                    .andExpect(cookie().maxAge(TICKET, 0))
                    .andExpect(cookie().path(TICKET, "/api/oauth"));
        }
    }

    @Test
    void sessionTicketCannotRegister() throws Exception {
        User user = createUser("member", Role.CLIENT, true);
        String subject = unique("sub");
        link(user, SessionMethod.GOOGLE, subject);
        Cookie signInTicket = ticketFor("google", google(subject, user.getEmail(), true));
        Cookie notYetOnTheForm = ticketFor("google", google(unique("sub"), address(), true));

        for (Cookie wrong : new Cookie[] {signInTicket, notYetOnTheForm}) {
            register(wrong, unique("x"), "CLIENT", null)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("OAUTH_FLOW_EXPIRED"));
        }
        exchange(signInTicket).andExpect(status().isOk());
    }
}
