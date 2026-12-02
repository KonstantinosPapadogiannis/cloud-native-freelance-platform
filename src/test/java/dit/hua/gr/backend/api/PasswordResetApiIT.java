package dit.hua.gr.backend.api;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.PasswordResetToken;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.PasswordResetTokenRepository;
import dit.hua.gr.backend.service.EmailService;
import dit.hua.gr.backend.service.PasswordResetTokens;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.env.Environment;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

class PasswordResetApiIT extends ApiTestBase {

    private static final AtomicInteger IP = new AtomicInteger();

    @MockitoSpyBean
    EmailService emailService;

    @Autowired
    PasswordResetTokenRepository resetTokens;

    @Autowired
    Environment env;

    @Autowired
    @Qualifier("passwordResetMailExecutor")
    ThreadPoolTaskExecutor mailExecutor;

    @BeforeEach
    void silenceMail() {
        doNothing().when(emailService).sendPasswordResetEmail(any(), any(), any());
    }

    /** A fresh client address per call, so the per-IP limit of one test never leaks into another. */
    private static String freshIp() {
        return "10.1." + (IP.incrementAndGet() / 250) + "." + (IP.get() % 250 + 1);
    }

    private ResultActions forgot(String email, String ip) throws Exception {
        String body = json.writeValueAsString(Map.of("email", email));
        return mvc.perform(post("/api/password/forgot")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .with(r -> {
                    r.setRemoteAddr(ip);
                    return r;
                }));
    }

    private ResultActions forgot(String email) throws Exception {
        return forgot(email, freshIp());
    }

    /** Looks the row up by hash without the write lock the service takes, which needs a transaction. */
    private PasswordResetToken stored(String token) {
        String hash = PasswordResetTokens.hash(token);
        return resetTokens.findAll().stream()
                .filter(t -> t.getTokenHash().equals(hash))
                .findFirst()
                .orElseThrow();
    }

    /** The mail goes out on a single worker thread, so a no-op queued behind it proves the queue is empty. */
    private void drainMail() throws Exception {
        mailExecutor.submit(() -> {}).get();
    }

    private String sentToken(String email) throws Exception {
        drainMail();
        ArgumentCaptor<String> token = ArgumentCaptor.forClass(String.class);
        verify(emailService, atLeastOnce()).sendPasswordResetEmail(eq(email), any(), token.capture());
        return token.getValue();
    }

    @Test
    void knownAndUnknownEmailGetIdenticalResponses() throws Exception {
        User u = createUser("known", Role.CLIENT, true);

        String known = forgot(u.getEmail())
                .andExpect(status().isAccepted())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String unknown = forgot("nobody-" + IP.incrementAndGet() + "@example.test")
                .andExpect(status().isAccepted())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertEquals("{\"status\":\"ACCEPTED\"}", known);
        assertEquals(known, unknown);
    }

    @Test
    void knownEmailGetsExactlyOneMailWithAWorkingLink() throws Exception {
        User u = createUser("one", Role.FREELANCER, true);

        forgot(u.getEmail()).andExpect(status().isAccepted());

        drainMail();
        verify(emailService, times(1)).sendPasswordResetEmail(eq(u.getEmail()), eq(u.getUsername()), any());
        String token = sentToken(u.getEmail());
        PasswordResetToken stored = stored(token);
        assertEquals(u.getId(), stored.getUser().getId());
        assertFalse(stored.isUsed());
        assertTrue(
                resetTokens.findAll().stream().noneMatch(t -> t.getTokenHash().equals(token)),
                "the raw token must not be stored");
    }

    @Test
    void unknownEmailSendsNothing() throws Exception {
        forgot("ghost-" + IP.incrementAndGet() + "@example.test").andExpect(status().isAccepted());

        drainMail();
        verify(emailService, never()).sendPasswordResetEmail(any(), any(), any());
    }

    @Test
    void emailLookupIgnoresCase() throws Exception {
        User u = createUser("casey", Role.CLIENT, true);

        forgot(u.getEmail().toUpperCase()).andExpect(status().isAccepted());

        drainMail();
        verify(emailService, times(1)).sendPasswordResetEmail(eq(u.getEmail()), any(), any());
    }

    @Test
    void unapprovedAccountGetsTheMailToo() throws Exception {
        User u = createUser("pending", Role.FREELANCER, false);

        forgot(u.getEmail()).andExpect(status().isAccepted());

        drainMail();
        verify(emailService, times(1)).sendPasswordResetEmail(eq(u.getEmail()), any(), any());
        assertFalse(users.findById(u.getId()).orElseThrow().isVerified());
    }

    @Test
    void secondRequestInvalidatesTheFirstToken() throws Exception {
        User u = createUser("twice", Role.CLIENT, true);

        forgot(u.getEmail()).andExpect(status().isAccepted());
        String first = sentToken(u.getEmail());
        forgot(u.getEmail()).andExpect(status().isAccepted());

        assertTrue(stored(first).isUsed());
        reset(first, "brand-new-pass-1")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("RESET_TOKEN_INVALID"));
        drainMail();
        ArgumentCaptor<String> tokens = ArgumentCaptor.forClass(String.class);
        verify(emailService, times(2)).sendPasswordResetEmail(eq(u.getEmail()), any(), tokens.capture());
        String second = tokens.getAllValues().get(1);
        assertNotEquals(first, second);
        assertFalse(stored(second).isUsed());
    }

    @Test
    void fourthRequestInAnHourSendsNothingButAnswersTheSame() throws Exception {
        User u = createUser("eager", Role.CLIENT, true);

        String first = null;
        for (int i = 0; i < 3; i++) {
            first = forgot(u.getEmail())
                    .andExpect(status().isAccepted())
                    .andReturn()
                    .getResponse()
                    .getContentAsString();
        }
        String fourth = forgot(u.getEmail())
                .andExpect(status().isAccepted())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertEquals(first, fourth);
        drainMail();
        verify(emailService, times(3)).sendPasswordResetEmail(eq(u.getEmail()), any(), any());
    }

    @Test
    void parallelRequestsStayWithinTheHourlyLimitOfTheAccount() throws Exception {
        User u = createUser("parallel", Role.CLIENT, true);
        int threads = 8;
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(threads);
        java.util.concurrent.CountDownLatch go = new java.util.concurrent.CountDownLatch(1);
        java.util.List<java.util.concurrent.Future<?>> done = new java.util.ArrayList<>();
        for (int i = 0; i < threads; i++) {
            String ip = freshIp();
            done.add(pool.submit(() -> {
                go.await();
                return forgot(u.getEmail(), ip).andReturn().getResponse().getStatus();
            }));
        }
        go.countDown();
        for (java.util.concurrent.Future<?> f : done) {
            assertEquals(202, f.get());
        }
        pool.shutdown();

        drainMail();
        verify(emailService, atMost(3)).sendPasswordResetEmail(eq(u.getEmail()), any(), any());
    }

    @Test
    void eleventhRequestFromOneIpIsRejectedWith429() throws Exception {
        String ip = freshIp();
        for (int i = 0; i < 10; i++) {
            forgot("burst-" + i + "@example.test", ip).andExpect(status().isAccepted());
        }

        forgot("burst-10@example.test", ip)
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"));
        forgot("burst-11@example.test", freshIp()).andExpect(status().isAccepted());
    }

    @Test
    void malformedEmailIs400() throws Exception {
        forgot("not-an-email")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    private static final String OLD_PASSWORD = "old-password-1";
    private static final String NEW_PASSWORD = "brand-new-pass-1";
    private static final String PROTECTED = "/api/project/my-projects";

    @Autowired
    PasswordEncoder encoder;

    @Autowired
    JdbcTemplate jdbc;

    /** A user whose password really is {@link #OLD_PASSWORD}; the base helper stores a placeholder. */
    private User account(Role role, boolean verified) {
        User u = createUser("reset", role, verified);
        u.setPassword(encoder.encode(OLD_PASSWORD));
        return users.save(u);
    }

    private String linkFor(User u) throws Exception {
        forgot(u.getEmail()).andExpect(status().isAccepted());
        drainMail();
        ArgumentCaptor<String> tokens = ArgumentCaptor.forClass(String.class);
        verify(emailService, atLeastOnce()).sendPasswordResetEmail(eq(u.getEmail()), any(), tokens.capture());
        return tokens.getValue();
    }

    private ResultActions reset(String token, String password) throws Exception {
        String body = json.writeValueAsString(Map.of("token", token, "password", password));
        return mvc.perform(post("/api/password/reset")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions login(User u, String password) throws Exception {
        String body = json.writeValueAsString(Map.of("username", u.getUsername(), "password", password));
        return mvc.perform(
                post("/api/login").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void validTokenChangesThePasswordAndOldPasswordStopsWorking() throws Exception {
        User u = account(Role.CLIENT, true);
        String token = linkFor(u);

        reset(token, NEW_PASSWORD).andExpect(status().isNoContent());

        login(u, NEW_PASSWORD).andExpect(status().isOk());
        login(u, OLD_PASSWORD).andExpect(status().isUnauthorized());
    }

    @Test
    void tokenCannotBeUsedTwice() throws Exception {
        User u = account(Role.CLIENT, true);
        String token = linkFor(u);
        reset(token, NEW_PASSWORD).andExpect(status().isNoContent());

        reset(token, "another-pass-2")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("RESET_TOKEN_INVALID"));

        login(u, NEW_PASSWORD).andExpect(status().isOk());
        login(u, "another-pass-2").andExpect(status().isUnauthorized());
    }

    @Test
    void expiredTokenIsRejected() throws Exception {
        User u = account(Role.CLIENT, true);
        String token = linkFor(u);
        jdbc.update(
                "update password_reset_tokens set expires_at = ? where token_hash = ?",
                OffsetDateTime.now(ZoneOffset.UTC).minusMinutes(1),
                PasswordResetTokens.hash(token));

        reset(token, NEW_PASSWORD)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("RESET_TOKEN_INVALID"));

        login(u, OLD_PASSWORD).andExpect(status().isOk());
    }

    @Test
    void unknownTokenIsRejectedWithTheSameBody() throws Exception {
        User u = account(Role.CLIENT, true);
        String token = linkFor(u);
        reset(token, NEW_PASSWORD).andExpect(status().isNoContent());
        String used = reset(token, NEW_PASSWORD)
                .andExpect(status().isBadRequest())
                .andReturn()
                .getResponse()
                .getContentAsString();

        String unknown = reset(PasswordResetTokens.generate(), NEW_PASSWORD)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("RESET_TOKEN_INVALID"))
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertEquals(used, unknown);
    }

    @Test
    void shortOrLongPasswordIs400AndKeepsTheTokenUsable() throws Exception {
        User u = account(Role.CLIENT, true);
        String token = linkFor(u);

        reset(token, "x".repeat(7))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        reset(token, "x".repeat(101))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));

        reset(token, NEW_PASSWORD).andExpect(status().isNoContent());
        login(u, NEW_PASSWORD).andExpect(status().isOk());
    }

    @Test
    void jwtIssuedBeforeTheResetIs401AfterIt() throws Exception {
        User u = account(Role.CLIENT, true);
        String before = tokenFor(u);
        mvc.perform(get(PROTECTED).header("Authorization", bearer(before))).andExpect(status().isOk());

        reset(linkFor(u), NEW_PASSWORD).andExpect(status().isNoContent());

        mvc.perform(get(PROTECTED).header("Authorization", bearer(before)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
        String fresh = json.readTree(login(u, NEW_PASSWORD)
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("token")
                .asText();
        mvc.perform(get(PROTECTED).header("Authorization", bearer(fresh))).andExpect(status().isOk());
    }

    @Test
    void resetDoesNotApproveAPendingAccount() throws Exception {
        User u = account(Role.FREELANCER, false);

        reset(linkFor(u), NEW_PASSWORD).andExpect(status().isNoContent());

        login(u, NEW_PASSWORD)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCOUNT_PENDING"));
        assertFalse(users.findById(u.getId()).orElseThrow().isVerified());
    }

    @Test
    void otherTokensOfTheUserAreInvalidatedAfterReset() throws Exception {
        User u = account(Role.CLIENT, true);
        String token = linkFor(u);
        String other = PasswordResetTokens.generate();
        resetTokens.save(new PasswordResetToken(
                u, PasswordResetTokens.hash(other), java.time.Instant.now().plusSeconds(600)));

        reset(token, NEW_PASSWORD).andExpect(status().isNoContent());

        reset(other, "another-pass-2")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("RESET_TOKEN_INVALID"));
        login(u, NEW_PASSWORD).andExpect(status().isOk());
    }

    @Test
    void clientAddressBehindAProxyIsTheForwardedOne() {
        assertEquals("native", env.getProperty("server.forward-headers-strategy"));
    }
}
