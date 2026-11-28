package dit.hua.gr.backend.api;

import dit.hua.gr.backend.model.PasswordResetToken;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.PasswordResetTokenRepository;
import dit.hua.gr.backend.service.EmailService;
import dit.hua.gr.backend.service.PasswordResetTokens;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.env.Environment;
import org.springframework.http.MediaType;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PasswordResetApiIT extends ApiTestBase {

    private static final AtomicInteger IP = new AtomicInteger();

    @MockitoSpyBean EmailService emailService;
    @Autowired PasswordResetTokenRepository resetTokens;
    @Autowired Environment env;
    @Autowired @Qualifier("passwordResetMailExecutor") ThreadPoolTaskExecutor mailExecutor;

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
        return mvc.perform(post("/api/password/forgot").contentType(MediaType.APPLICATION_JSON).content(body)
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
        return resetTokens.findAll().stream().filter(t -> t.getTokenHash().equals(hash)).findFirst().orElseThrow();
    }

    /** The mail goes out on a single worker thread, so a no-op queued behind it proves the queue is empty. */
    private void drainMail() throws Exception {
        mailExecutor.submit(() -> { }).get();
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

        String known = forgot(u.getEmail()).andExpect(status().isAccepted())
                .andReturn().getResponse().getContentAsString();
        String unknown = forgot("nobody-" + IP.incrementAndGet() + "@example.test").andExpect(status().isAccepted())
                .andReturn().getResponse().getContentAsString();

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
        assertTrue(resetTokens.findAll().stream().noneMatch(t -> t.getTokenHash().equals(token)),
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
            first = forgot(u.getEmail()).andExpect(status().isAccepted())
                    .andReturn().getResponse().getContentAsString();
        }
        String fourth = forgot(u.getEmail()).andExpect(status().isAccepted())
                .andReturn().getResponse().getContentAsString();

        assertEquals(first, fourth);
        drainMail();
        verify(emailService, times(3)).sendPasswordResetEmail(eq(u.getEmail()), any(), any());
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
        forgot("not-an-email").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    void clientAddressBehindAProxyIsTheForwardedOne() {
        assertEquals("framework", env.getProperty("server.forward-headers-strategy"));
    }
}
