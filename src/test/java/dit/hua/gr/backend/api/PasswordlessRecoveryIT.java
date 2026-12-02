package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import dit.hua.gr.backend.model.Passkey;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.MailRepository;
import dit.hua.gr.backend.repository.PasskeyRepository;
import dit.hua.gr.backend.service.EmailService;
import dit.hua.gr.backend.support.OAuthTestBase;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.MediaType;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

/** An account without a password gets its first one through the existing "forgot password" flow. */
class PasswordlessRecoveryIT extends OAuthTestBase {

    private static final String NEW_PASSWORD = "a-brand-new-password";

    @MockitoSpyBean
    EmailService emailService;

    @Autowired
    MailRepository mails;

    @Autowired
    PasskeyRepository passkeys;

    @Autowired
    @Qualifier("passwordResetMailExecutor")
    ThreadPoolTaskExecutor resetMail;

    @Autowired
    @Qualifier("securityMailExecutor")
    ThreadPoolTaskExecutor securityMail;

    @BeforeEach
    void captureResetLinks() {
        doNothing().when(emailService).sendPasswordResetEmail(any(), any(), any());
    }

    private User providerAccount(boolean emailVerified) {
        User user = createUser("recover", Role.CLIENT, true);
        user.setPassword(null);
        user.setEmailVerified(emailVerified);
        return users.save(user);
    }

    private void resetPasswordByEmail(User user) throws Exception {
        mvc.perform(post("/api/password/forgot")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", user.getEmail())))
                        .with(from(unique("ip"))))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("ACCEPTED"));
        resetMail.submit(() -> {}).get(5, TimeUnit.SECONDS);
        ArgumentCaptor<String> token = ArgumentCaptor.forClass(String.class);
        verify(emailService, atLeastOnce()).sendPasswordResetEmail(eq(user.getEmail()), any(), token.capture());
        mvc.perform(post("/api/password/reset")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("token", token.getValue(), "password", NEW_PASSWORD))))
                .andExpect(status().is2xxSuccessful());
    }

    private void addPasskeyTo(User user) {
        passkeys.save(new Passkey(
                user.getId(),
                unique("credential"),
                new byte[] {1},
                true,
                "internal",
                false,
                null,
                null,
                "Κλειδί",
                clock.instant()));
    }

    private ResultActions passwordSignIn(User user) throws Exception {
        return mvc.perform(post("/api/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("username", user.getUsername(), "password", NEW_PASSWORD))));
    }

    private List<Mail> notices(User user) throws Exception {
        securityMail.submit(() -> {}).get(5, TimeUnit.SECONDS);
        return mails.findByRecipientOrderBySentAtDesc(user.getEmail()).stream()
                .filter(m -> m.getMailType() == MailType.SECURITY_NOTIFICATION)
                .toList();
    }

    @Test
    void passwordlessAccountGetsAFirstPasswordAndSignsInWithIt() throws Exception {
        User user = providerAccount(true);

        resetPasswordByEmail(user);

        passwordSignIn(user)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").exists());
    }

    @Test
    void unverifiedPasswordlessAccountLosesItsProviders() throws Exception {
        User user = providerAccount(false);
        String subject = unique("g");
        link(user, SessionMethod.GOOGLE, subject);
        link(user, SessionMethod.GITHUB, unique("gh"));

        resetPasswordByEmail(user);

        assertThat(identities.countByUserId(user.getId())).isZero();
        assertThat(notices(user))
                .singleElement()
                .satisfies(m -> assertThat(m.getContent()).contains("Google").contains("GitHub"));
        assertThat(users.findById(user.getId()).orElseThrow().isEmailVerified()).isFalse();
        assertThat(location(comeBack("google", start("google"), google(subject, user.getEmail(), true))))
                .contains("oauth_error=OAUTH_EMAIL_IN_USE");
        passwordSignIn(user).andExpect(status().isOk());
    }

    @Test
    void unverifiedPasswordlessAccountLosesItsPasskeys() throws Exception {
        User user = providerAccount(false);
        addPasskeyTo(user);

        resetPasswordByEmail(user);

        assertThat(passkeys.countByUserId(user.getId())).isZero();
        assertThat(notices(user))
                .singleElement()
                .satisfies(m -> assertThat(m.getContent()).contains("Κλειδί"));
    }

    @Test
    void verifiedPasswordlessAccountKeepsItsPasskeys() throws Exception {
        User user = providerAccount(true);
        addPasskeyTo(user);

        resetPasswordByEmail(user);

        assertThat(passkeys.countByUserId(user.getId())).isEqualTo(1);
        assertThat(notices(user)).isEmpty();
    }

    @Test
    void passwordAccountKeepsItsPasskeys() throws Exception {
        User user = createUser("haspasskey", Role.CLIENT, true);
        addPasskeyTo(user);

        resetPasswordByEmail(user);

        assertThat(passkeys.countByUserId(user.getId())).isEqualTo(1);
    }

    @Test
    void verifiedPasswordlessAccountKeepsItsProviders() throws Exception {
        User user = providerAccount(true);
        link(user, SessionMethod.GOOGLE, unique("g"));

        resetPasswordByEmail(user);

        assertThat(identities.countByUserId(user.getId())).isEqualTo(1);
        assertThat(notices(user)).isEmpty();
    }

    @Test
    void passwordAccountKeepsItsProviders() throws Exception {
        User user = createUser("haspassword", Role.CLIENT, true);
        link(user, SessionMethod.GOOGLE, unique("g"));

        resetPasswordByEmail(user);

        assertThat(identities.countByUserId(user.getId())).isEqualTo(1);
        assertThat(notices(user)).isEmpty();
    }
}
