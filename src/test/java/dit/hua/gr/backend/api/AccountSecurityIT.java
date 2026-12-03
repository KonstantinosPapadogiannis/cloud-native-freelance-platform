package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.ExternalIdentity;
import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.MailRepository;
import dit.hua.gr.backend.support.FakeOAuthProvider.Account;
import dit.hua.gr.backend.support.OAuthTestBase;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpHeaders;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/** Adding and removing providers from the account security page. */
class AccountSecurityIT extends OAuthTestBase {

    private static final String SECURITY = APP + "/account/security";

    @Autowired
    MailRepository mails;

    @Autowired
    @Qualifier("securityMailExecutor")
    ThreadPoolTaskExecutor mailExecutor;

    private ResultActions overview(String token) throws Exception {
        return mvc.perform(get("/api/account/security").header(HttpHeaders.AUTHORIZATION, bearer(token)));
    }

    private ResultActions requestLink(String token, String provider) throws Exception {
        return mvc.perform(
                post("/api/account/identities/" + provider).header(HttpHeaders.AUTHORIZATION, bearer(token)));
    }

    private ResultActions remove(String token, String provider) throws Exception {
        return mvc.perform(
                delete("/api/account/identities/" + provider).header(HttpHeaders.AUTHORIZATION, bearer(token)));
    }

    private Flow beginLink(String token, String provider) throws Exception {
        MvcResult result =
                requestLink(token, provider).andExpect(status().isOk()).andReturn();
        String url = json.readTree(result.getResponse().getContentAsString())
                .get("authorizationUrl")
                .asText();
        Cookie cookie = result.getResponse().getCookie("eh_oauth_flow");
        assertThat(cookie).isNotNull();
        assertThat(cookie.isHttpOnly()).isTrue();
        return new Flow(url, cookie);
    }

    /** The security notices sent to this user, after the mail thread has caught up. */
    private List<Mail> notices(User user) throws Exception {
        mailExecutor.submit(() -> {}).get(5, TimeUnit.SECONDS);
        return mails.findByRecipientOrderBySentAtDesc(user.getEmail()).stream()
                .filter(m -> m.getMailType() == MailType.SECURITY_NOTIFICATION)
                .toList();
    }

    private List<SessionMethod> providersOf(User user) {
        return identities.findByUserIdOrderByCreatedAt(user.getId()).stream()
                .map(ExternalIdentity::getProvider)
                .toList();
    }

    @Test
    void overviewListsPasswordAndIdentities() throws Exception {
        User user = createUser("overview", Role.CLIENT, true);
        link(user, SessionMethod.GITHUB, unique("gh"));

        overview(tokenFor(user))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(user.getEmail()))
                .andExpect(jsonPath("$.hasPassword").value(true))
                .andExpect(jsonPath("$.canLinkProviders").value(true))
                .andExpect(jsonPath("$.recentSignIn").value(true))
                .andExpect(jsonPath("$.identities.length()").value(1))
                .andExpect(jsonPath("$.identities[0].provider").value("github"))
                .andExpect(jsonPath("$.identities[0].email").value(user.getEmail()))
                .andExpect(jsonPath("$.identities[0].createdAt").exists())
                .andExpect(jsonPath("$.identities[0].subject").doesNotExist());
    }

    @Test
    void linkAddsTheIdentityAndSendsAnEmail() throws Exception {
        User user = createUser("linker", Role.FREELANCER, true);
        Account account = google(unique("g"), user.getEmail(), true);

        MvcResult back = comeBack("google", beginLink(tokenFor(user), "google"), account);

        assertThat(location(back)).isEqualTo(SECURITY + "?linked=google");
        assertThat(ticket(back)).isNull();
        assertThat(providersOf(user)).containsExactly(SessionMethod.GOOGLE);
        assertThat(notices(user))
                .singleElement()
                .satisfies(m -> assertThat(m.getContent()).contains("Google").contains(SECURITY));

        // The same account again changes nothing and says nothing.
        MvcResult again = comeBack("google", beginLink(tokenFor(user), "google"), account);
        assertThat(location(again)).isEqualTo(SECURITY + "?linked=google");
        assertThat(providersOf(user)).containsExactly(SessionMethod.GOOGLE);
        assertThat(notices(user)).hasSize(1);

        exchange(ticketFor("google", account))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SIGNED_IN"));
    }

    @Test
    void linkIgnoresADifferentProviderEmail() throws Exception {
        User user = createUser("othermail", Role.CLIENT, true);
        User someoneElse = createUser("mailowner", Role.CLIENT, true);

        MvcResult back = comeBack(
                "google", beginLink(tokenFor(user), "google"), google(unique("g"), someoneElse.getEmail(), true));

        assertThat(location(back)).isEqualTo(SECURITY + "?linked=google");
        User after = users.findById(user.getId()).orElseThrow();
        assertThat(after.getEmail()).isEqualTo(user.getEmail());
        assertThat(after.isEmailVerified()).isFalse();
        assertThat(providersOf(someoneElse)).isEmpty();
    }

    @Test
    void staleSignInNeedsReauthentication() throws Exception {
        User user = createUser("stale", Role.CLIENT, true);
        link(user, SessionMethod.GITHUB, unique("gh"));
        String token = tokenFor(user);

        clock.advance(Duration.ofMinutes(11));
        mvc.perform(post("/api/session/activity").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk());

        overview(token).andExpect(jsonPath("$.recentSignIn").value(false));
        requestLink(token, "google")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));
        remove(token, "github")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("REAUTH_REQUIRED"));
        assertThat(providersOf(user)).containsExactly(SessionMethod.GITHUB);
    }

    @Test
    void adminCannotLinkOrRemove() throws Exception {
        User admin = createUser("secadmin", Role.ADMIN, true);
        String token = tokenFor(admin);

        overview(token).andExpect(jsonPath("$.canLinkProviders").value(false));
        requestLink(token, "google")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("OAUTH_NOT_ALLOWED"));
        remove(token, "google")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("OAUTH_NOT_ALLOWED"));
    }

    @Test
    void identityOfAnotherUserIsRefused() throws Exception {
        User owner = createUser("owner", Role.CLIENT, true);
        User intruder = createUser("intruder", Role.CLIENT, true);
        String subject = unique("g");
        link(owner, SessionMethod.GOOGLE, subject);

        MvcResult back =
                comeBack("google", beginLink(tokenFor(intruder), "google"), google(subject, intruder.getEmail(), true));

        assertThat(location(back)).isEqualTo(SECURITY + "?oauth_error=OAUTH_IDENTITY_IN_USE&provider=google");
        assertThat(providersOf(intruder)).isEmpty();
        assertThat(providersOf(owner)).containsExactly(SessionMethod.GOOGLE);
    }

    @Test
    void secondAccountOfTheSameProviderIsRefused() throws Exception {
        User user = createUser("twice", Role.CLIENT, true);
        link(user, SessionMethod.GOOGLE, unique("g"));

        MvcResult back =
                comeBack("google", beginLink(tokenFor(user), "google"), google(unique("g"), user.getEmail(), true));

        assertThat(location(back)).isEqualTo(SECURITY + "?oauth_error=OAUTH_PROVIDER_ALREADY_LINKED&provider=google");
        assertThat(providersOf(user)).containsExactly(SessionMethod.GOOGLE);
        assertThat(notices(user)).isEmpty();
    }

    @Test
    void cancelledLinkReturnsToTheSecurityPage() throws Exception {
        User user = createUser("cancel", Role.CLIENT, true);
        Flow flow = beginLink(tokenFor(user), "google");

        MvcResult back =
                callback("google", flow.cookie(), Map.of("state", flow.param("state"), "error", "access_denied"));

        assertThat(location(back)).isEqualTo(SECURITY + "?oauth_error=OAUTH_CANCELLED&provider=google");
    }

    @Test
    void logoutCancelsAPendingLink() throws Exception {
        User user = createUser("leaver", Role.CLIENT, true);
        String token = tokenFor(user);
        Flow flow = beginLink(token, "google");
        mvc.perform(post("/api/logout").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().is2xxSuccessful());

        MvcResult back = comeBack("google", flow, google(unique("g"), user.getEmail(), true));

        assertThat(location(back)).isEqualTo(SECURITY + "?oauth_error=OAUTH_FLOW_EXPIRED&provider=google");
        assertThat(providersOf(user)).isEmpty();
    }

    @Test
    void passwordResetCancelsAPendingLink() throws Exception {
        User user = createUser("resetter", Role.CLIENT, true);
        Flow flow = beginLink(tokenFor(user), "google");
        // What a password reset does to the account; its sessions stay in the table.
        User changed = users.findById(user.getId()).orElseThrow();
        changed.setTokenVersion(changed.getTokenVersion() + 1);
        users.save(changed);

        MvcResult back = comeBack("google", flow, google(unique("g"), user.getEmail(), true));

        assertThat(location(back)).isEqualTo(SECURITY + "?oauth_error=OAUTH_FLOW_EXPIRED&provider=google");
        assertThat(providersOf(user)).isEmpty();
    }

    @Test
    void linkFromAnotherBrowserIsRefused() throws Exception {
        User user = createUser("victim", Role.CLIENT, true);
        Flow mine = beginLink(tokenFor(user), "google");
        Flow theirs = start("google");
        String code = fake.authorize(mine.authorizationUrl(), google(unique("g"), user.getEmail(), true));

        MvcResult back = callback("google", theirs.cookie(), Map.of("state", mine.param("state"), "code", code));

        assertThat(location(back)).contains("oauth_error=OAUTH_FLOW_EXPIRED");
        assertThat(providersOf(user)).isEmpty();
    }

    @Test
    void removeDeletesAndSendsAnEmail() throws Exception {
        User user = createUser("remover", Role.CLIENT, true);
        String subject = unique("g");
        link(user, SessionMethod.GOOGLE, subject);

        remove(tokenFor(user), "google").andExpect(status().isNoContent());

        assertThat(providersOf(user)).isEmpty();
        assertThat(notices(user))
                .singleElement()
                .satisfies(m -> assertThat(m.getContent()).contains("Google"));
    }

    @Test
    void removingAProviderEndsTheSessionsItOpened() throws Exception {
        User user = createUser("revoker", Role.CLIENT, true);
        link(user, SessionMethod.GOOGLE, unique("g"));
        link(user, SessionMethod.GITHUB, unique("gh"));
        String current = sessions.start(user, SessionMethod.GOOGLE);
        String elsewhere = sessions.start(user, SessionMethod.GOOGLE);
        String other = sessions.start(user, SessionMethod.GITHUB);
        String password = tokenFor(user);

        remove(current, "google").andExpect(status().isNoContent());

        overview(elsewhere).andExpect(status().isUnauthorized());
        // The session that asked stays, so the user is not thrown out of the page they are using.
        overview(current).andExpect(status().isOk());
        overview(other).andExpect(status().isOk());
        overview(password).andExpect(status().isOk());
    }

    @Test
    void lastMethodCannotBeRemoved() throws Exception {
        User user = createUser("onlyone", Role.CLIENT, true);
        user.setPassword(null);
        users.save(user);
        link(user, SessionMethod.GOOGLE, unique("g"));

        remove(tokenFor(user), "google")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LAST_SIGN_IN_METHOD"));

        assertThat(providersOf(user)).containsExactly(SessionMethod.GOOGLE);
    }

    @Test
    void removingUnlinkedProviderIs404() throws Exception {
        User user = createUser("nothing", Role.CLIENT, true);
        String token = tokenFor(user);

        remove(token, "google").andExpect(status().isNotFound());
        remove(token, "myspace").andExpect(status().isNotFound());
    }

    @Test
    void accountEndpointsRequireAToken() throws Exception {
        mvc.perform(get("/api/account/security")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/account/identities/google")).andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/account/identities/google")).andExpect(status().isUnauthorized());
    }

    @Test
    void concurrentRemovalKeepsOneMethod() throws Exception {
        ExecutorService threads = Executors.newFixedThreadPool(2);
        try {
            // Repeated, because an unlocked count only fails when the two requests really overlap.
            for (int round = 0; round < 10; round++) {
                User user = createUser("racer", Role.CLIENT, true);
                user.setPassword(null);
                users.save(user);
                link(user, SessionMethod.GOOGLE, unique("g"));
                link(user, SessionMethod.GITHUB, unique("gh"));
                String token = tokenFor(user);
                CountDownLatch go = new CountDownLatch(1);
                List<Future<Integer>> results = List.of("google", "github").stream()
                        .map(provider -> threads.submit(() -> {
                            go.await();
                            return remove(token, provider)
                                    .andReturn()
                                    .getResponse()
                                    .getStatus();
                        }))
                        .toList();
                go.countDown();

                assertThat(List.of(
                                results.get(0).get(10, TimeUnit.SECONDS),
                                results.get(1).get(10, TimeUnit.SECONDS)))
                        .containsExactlyInAnyOrder(204, 409);
                assertThat(providersOf(user)).hasSize(1);
            }
        } finally {
            threads.shutdownNow();
        }
    }
}
