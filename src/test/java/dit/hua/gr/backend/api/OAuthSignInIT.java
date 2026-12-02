package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import dit.hua.gr.backend.model.ExternalIdentity;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.AuthSessionRepository;
import dit.hua.gr.backend.support.FakeOAuthProvider.Account;
import dit.hua.gr.backend.support.OAuthTestBase;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MvcResult;

class OAuthSignInIT extends OAuthTestBase {

    @Autowired
    private AuthSessionRepository authSessions;

    private static String failure(String code, String provider) {
        return APP + "/login?oauth_error=" + code + "&provider=" + provider;
    }

    /** A linked account at the given provider, with the answer the provider would give for it. */
    private Account linked(String provider, User user) {
        String subject = unique("sub");
        return switch (provider) {
            case "google" -> {
                link(user, SessionMethod.GOOGLE, subject);
                yield google(subject, user.getEmail(), true);
            }
            case "github" -> {
                long id = System.nanoTime();
                link(user, SessionMethod.GITHUB, Long.toString(id));
                yield github(id, user.getEmail());
            }
            default -> {
                link(user, SessionMethod.MICROSOFT, TENANT + ":" + subject);
                yield microsoft(subject, user.getEmail());
            }
        };
    }

    @Test
    void startRedirectsWithPkceStateNonceAndBrowserCookie() throws Exception {
        Flow flow = start("google");

        assertThat(flow.authorizationUrl()).startsWith(fake.baseUrl() + "/authorize?");
        assertThat(flow.param("response_type")).isEqualTo("code");
        assertThat(flow.param("client_id")).isEqualTo("test-client");
        assertThat(flow.param("redirect_uri")).isEqualTo(APP + "/api/oauth/google/callback");
        assertThat(flow.param("scope")).isEqualTo("openid email profile");
        assertThat(flow.param("state")).hasSize(43);
        assertThat(flow.param("nonce")).hasSize(43);
        assertThat(flow.param("code_challenge")).hasSize(43);
        assertThat(flow.param("code_challenge_method")).isEqualTo("S256");
        assertThat(flow.param("prompt")).isEqualTo("select_account");
        assertThat(flow.authorizationUrl()).doesNotContain("client_secret").doesNotContain("code_verifier");
        assertThat(flow.cookie().isHttpOnly()).isTrue();
        assertThat(flow.cookie().getPath()).isEqualTo("/api/oauth");
        assertThat(flow.cookie().getMaxAge()).isEqualTo(600);
        assertThat(flow.cookie().getAttribute("SameSite")).isEqualTo("Lax");
        assertThat(flow.cookie().getValue()).isNotEqualTo(flow.param("state"));

        Flow github = start("github");
        assertThat(github.param("nonce")).isNull();
        assertThat(github.param("prompt")).isNull();
    }

    @Test
    void startOfAnUnconfiguredProviderIs404() throws Exception {
        mvc.perform(get("/api/oauth/twitter/start"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void startIsRateLimitedPerAddress() throws Exception {
        for (int i = 0; i < 30; i++) {
            mvc.perform(get("/api/oauth/github/start").with(from("10.9.9.9"))).andExpect(status().isFound());
        }
        // The button is a plain link, so the refusal has to land on a page that can explain it.
        MvcResult refused = mvc.perform(get("/api/oauth/github/start").with(from("10.9.9.9")))
                .andExpect(status().isFound())
                .andReturn();
        assertThat(location(refused)).isEqualTo(failure("TOO_MANY_REQUESTS", "github"));
        assertThat(refused.getResponse().getCookies()).isEmpty();
        mvc.perform(get("/api/oauth/github/start").with(from("10.9.9.10"))).andExpect(status().isFound());
    }

    @ParameterizedTest
    @ValueSource(strings = {"google", "github", "microsoft"})
    void knownIdentitySignsInWithASessionOfThatMethod(String provider) throws Exception {
        User user = createUser("anna", Role.CLIENT, true);
        Account account = linked(provider, user);

        MvcResult back = comeBack(provider, start(provider), account);
        assertThat(location(back)).isEqualTo(APP + "/oauth/complete");
        assertThat(ticket(back).isHttpOnly()).isTrue();
        assertThat(ticket(back).getMaxAge()).isEqualTo(60);

        String body = exchange(ticket(back))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SIGNED_IN"))
                .andExpect(jsonPath("$.role").value("CLIENT"))
                .andExpect(jsonPath("$.isVerified").value(true))
                .andExpect(cookie().maxAge("eh_oauth_ticket", 0))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String token = JsonPath.read(body, "$.token");

        mvc.perform(get("/api/session").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk());
        assertThat(authSessions.findAll())
                .filteredOn(s -> s.getUserId().equals(user.getId()))
                .extracting(s -> s.getMethod().name())
                .containsExactly(provider.toUpperCase());
        assertThat(identities.findByUserIdOrderByCreatedAt(user.getId()))
                .extracting(ExternalIdentity::getLastUsedAt)
                .doesNotContainNull();
    }

    @Test
    void pendingUserGetsAccountPending() throws Exception {
        User user = createUser("pending", Role.FREELANCER, false);
        Cookie ticket = ticketFor("google", linked("google", user));

        exchange(ticket)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCOUNT_PENDING"));
        exchange(ticket)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("OAUTH_FLOW_EXPIRED"));
        assertThat(authSessions.findAll()).noneMatch(s -> s.getUserId().equals(user.getId()));
    }

    @Test
    void adminWithALinkedIdentityIsRefused() throws Exception {
        User admin = createUser("boss", Role.ADMIN, true);

        MvcResult back = comeBack("github", start("github"), linked("github", admin));

        assertThat(location(back)).isEqualTo(failure("OAUTH_NOT_ALLOWED", "github"));
        assertThat(ticket(back)).isNull();
    }

    @Test
    void aUserPromotedToAdminAfterTheCallbackIsRefused() throws Exception {
        User user = createUser("rising", Role.CLIENT, true);
        Cookie ticket = ticketFor("google", linked("google", user));
        user.setRole(Role.ADMIN);
        users.save(user);

        exchange(ticket)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("OAUTH_NOT_ALLOWED"));
    }

    @Test
    void unknownIdentityWithExistingEmailIsNotLinked() throws Exception {
        User user = createUser("owner", Role.CLIENT, true);
        long before = identities.count();

        MvcResult back = comeBack(
                "google", start("google"), google(unique("sub"), user.getEmail().toUpperCase(), true));

        assertThat(location(back)).isEqualTo(failure("OAUTH_EMAIL_IN_USE", "google"));
        assertThat(ticket(back)).isNull();
        assertThat(identities.count()).isEqualTo(before);
    }

    @Test
    void unknownIdentityWithFreeEmailAsksForRegistration() throws Exception {
        String email = unique("new") + "@example.test";
        Cookie ticket = ticketFor("google", google(unique("sub"), email, true));

        MvcResult first = exchange(ticket)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("REGISTRATION_REQUIRED"))
                .andExpect(jsonPath("$.provider").value("google"))
                .andExpect(jsonPath("$.email").value(email))
                .andExpect(jsonPath("$.emailLocked").value(true))
                .andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(cookie().maxAge("eh_oauth_ticket", 900))
                .andReturn();
        Cookie form = ticket(first);
        assertThat(form.getValue()).isNotEqualTo(ticket.getValue());

        // A reload of the sign-up page.
        String again = exchange(form)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat(again).isEqualTo(first.getResponse().getContentAsString());
        exchange(ticket).andExpect(status().isBadRequest());
    }

    @Test
    void cancelledAtProvider() throws Exception {
        Flow flow = start("microsoft");

        MvcResult back =
                callback("microsoft", flow.cookie(), Map.of("state", flow.param("state"), "error", "access_denied"));

        assertThat(location(back)).isEqualTo(failure("OAUTH_CANCELLED", "microsoft"));
        assertThat(back.getResponse().getCookie("eh_oauth_flow").getMaxAge()).isZero();
    }

    @Test
    void providerFailure() throws Exception {
        Flow flow = start("github");
        assertThat(location(callback(
                        "github", flow.cookie(), Map.of("state", flow.param("state"), "error", "server_error"))))
                .isEqualTo(failure("OAUTH_PROVIDER_ERROR", "github"));

        Flow noCode = start("github");
        assertThat(location(callback("github", noCode.cookie(), Map.of("state", noCode.param("state")))))
                .isEqualTo(failure("OAUTH_PROVIDER_ERROR", "github"));

        Account refused = new Account(null, Map.of("id", 1), null, true);
        assertThat(location(comeBack("github", start("github"), refused)))
                .isEqualTo(failure("OAUTH_PROVIDER_ERROR", "github"));
    }

    @Test
    void stateCannotBeReused() throws Exception {
        Flow flow = start("google");
        Account account = google(unique("sub"), unique("a") + "@example.test", true);
        comeBack("google", flow, account);

        MvcResult second = comeBack("google", flow, account);

        assertThat(location(second)).isEqualTo(failure("OAUTH_FLOW_EXPIRED", "google"));
        assertThat(ticket(second)).isNull();
    }

    @Test
    void stateFromAnotherBrowserIsRefusedAndStaysUsable() throws Exception {
        Flow flow = start("google");
        Flow other = start("google");
        Account account = google(unique("sub"), unique("a") + "@example.test", true);

        for (Cookie wrong : new Cookie[] {null, other.cookie()}) {
            assertThat(location(callback("google", wrong, Map.of("state", flow.param("state"), "code", "stolen"))))
                    .isEqualTo(failure("OAUTH_FLOW_EXPIRED", "google"));
        }
        assertThat(location(comeBack("google", flow, account))).isEqualTo(APP + "/oauth/complete");
    }

    @Test
    void expiredStateIsRefused() throws Exception {
        Flow flow = start("google");
        clock.advance(Duration.ofMinutes(10).plusSeconds(1));

        assertThat(location(comeBack("google", flow, google("s", "a@example.test", true))))
                .isEqualTo(failure("OAUTH_FLOW_EXPIRED", "google"));
    }

    @Test
    void stateOfAnotherProviderIsRefused() throws Exception {
        Flow flow = start("google");

        assertThat(location(callback("github", flow.cookie(), Map.of("state", flow.param("state"), "code", "x"))))
                .isEqualTo(failure("OAUTH_FLOW_EXPIRED", "github"));
    }

    @Test
    void ticketIsSingleUse() throws Exception {
        User user = createUser("once", Role.CLIENT, true);
        Cookie ticket = ticketFor("google", linked("google", user));

        exchange(ticket).andExpect(status().isOk());
        exchange(ticket)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("OAUTH_FLOW_EXPIRED"));
        exchange(null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("OAUTH_FLOW_EXPIRED"));
    }

    @Test
    void ticketExpiresAfterOneMinute() throws Exception {
        User user = createUser("slow", Role.CLIENT, true);
        Cookie ticket = ticketFor("google", linked("google", user));
        clock.advance(Duration.ofSeconds(61));

        exchange(ticket)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("OAUTH_FLOW_EXPIRED"));
    }

    @Test
    void passwordResetCancelsAPendingTicket() throws Exception {
        User user = createUser("reset", Role.CLIENT, true);
        Cookie ticket = ticketFor("google", linked("google", user));
        user.setTokenVersion(user.getTokenVersion() + 1);
        users.save(user);

        exchange(ticket)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("OAUTH_FLOW_EXPIRED"));
    }

    @Test
    void callbackRedirectNeverCarriesATokenOrTicket() throws Exception {
        User user = createUser("quiet", Role.CLIENT, true);

        MvcResult back = comeBack("google", start("google"), linked("google", user));

        assertThat(location(back))
                .doesNotContain("?")
                .doesNotContain(ticket(back).getValue());
        assertThat(back.getResponse().getContentAsString()).isEmpty();
        assertThat(back.getResponse().getHeader(HttpHeaders.CACHE_CONTROL)).contains("no-store");
    }
}
