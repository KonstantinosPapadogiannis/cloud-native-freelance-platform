package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.AuthSessionRepository;
import dit.hua.gr.backend.repository.WebauthnUserRepository;
import dit.hua.gr.backend.support.PasskeyTestBase;
import dit.hua.gr.backend.support.SoftwareAuthenticator;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Signing in with a passkey, with no username. */
class PasskeySignInIT extends PasskeyTestBase {

    private static final AtomicInteger ADDRESS = new AtomicInteger();

    @Autowired
    AuthSessionRepository authSessions;

    @Autowired
    WebauthnUserRepository webauthnUsers;

    @Autowired
    PasswordEncoder passwords;

    /** Every test calls from its own address, so the limit of one does not reach the next. */
    private final String address = "passkey-" + ADDRESS.incrementAndGet();

    private record Enrolled(User user, SoftwareAuthenticator device, long id) {}

    private Enrolled enrolled(String name) throws Exception {
        User user = createUser(name, Role.CLIENT, true);
        SoftwareAuthenticator device = authenticator();
        long id = addPasskey(tokenFor(user), device, "Φορητός");
        return new Enrolled(user, device, id);
    }

    private static RequestPostProcessor from(String address) {
        return request -> {
            request.setRemoteAddr(address);
            return request;
        };
    }

    private ResultActions signInOptions() throws Exception {
        return mvc.perform(post("/api/public/passkeys/options").with(from(address)));
    }

    private ResultActions signIn(String ticket, String credential) throws Exception {
        String body = json.writeValueAsString(Map.of("ticket", ticket, "credential", json.readTree(credential)));
        return mvc.perform(post("/api/public/passkeys/session")
                .with(from(address))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions signInWith(SoftwareAuthenticator device) throws Exception {
        Ceremony ceremony = ceremony(signInOptions());
        return signIn(ceremony.ticket(), device.get(ceremony.publicKey()));
    }

    private long passkeySessions(User user) {
        return authSessions.findAll().stream()
                .filter(s -> s.getUserId().equals(user.getId()) && s.getMethod() == SessionMethod.PASSKEY)
                .count();
    }

    private void refused(ResultActions result, User user, String code) throws Exception {
        result.andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(code))
                .andExpect(jsonPath("$.token").doesNotExist());
        assertThat(passkeySessions(user)).isZero();
    }

    @Test
    void optionsNameNoCredentialAndStoreNoUser() throws Exception {
        long before = webauthnUsers.count();

        signInOptions()
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.ticket").isNotEmpty())
                .andExpect(jsonPath("$.publicKey.challenge").isNotEmpty())
                .andExpect(jsonPath("$.publicKey.rpId").value("localhost"))
                .andExpect(jsonPath("$.publicKey.userVerification").value("required"))
                .andExpect(jsonPath("$.publicKey.allowCredentials").isEmpty());

        assertThat(webauthnUsers.count()).isEqualTo(before);
    }

    @Test
    void signsInWithNoUsername() throws Exception {
        Enrolled owner = enrolled("pk-signin");

        String body = signInWith(owner.device())
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.role").value("CLIENT"))
                .andExpect(jsonPath("$.isVerified").value(true))
                .andReturn()
                .getResponse()
                .getContentAsString();

        JsonNode response = json.readTree(body);
        overview(response.path("token").asText())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.passkeys[0].lastUsedAt").isNotEmpty());
        assertThat(passkeySessions(owner.user())).isEqualTo(1);
    }

    @Test
    void anUnknownOrRemovedCredentialIsNamedAsSuch() throws Exception {
        Enrolled owner = enrolled("pk-removed");
        SoftwareAuthenticator stranger = authenticator();
        stranger.userHandle = owner.device().userHandle;
        refused(signInWith(stranger), owner.user(), "PASSKEY_UNKNOWN");

        passkeys.deleteById(owner.id());

        refused(signInWith(owner.device()), owner.user(), "PASSKEY_UNKNOWN");
    }

    @Test
    void aTicketWorksOnce() throws Exception {
        Enrolled owner = enrolled("pk-reuse");
        Ceremony ceremony = ceremony(signInOptions());
        signIn(ceremony.ticket(), owner.device().get(ceremony.publicKey())).andExpect(status().isOk());

        signIn(ceremony.ticket(), owner.device().get(ceremony.publicKey()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("PASSKEY_FAILED"));

        assertThat(passkeySessions(owner.user())).isEqualTo(1);
    }

    @Test
    void anExpiredTicketFails() throws Exception {
        Enrolled owner = enrolled("pk-late");
        Ceremony ceremony = ceremony(signInOptions());
        clock.advance(Duration.ofMinutes(6));

        refused(signIn(ceremony.ticket(), owner.device().get(ceremony.publicKey())), owner.user(), "PASSKEY_FAILED");
    }

    @Test
    void aRegistrationTicketDoesNotSignIn() throws Exception {
        Enrolled owner = enrolled("pk-purpose");
        Ceremony registration = ceremony(registrationOptions(tokenFor(owner.user())));

        refused(
                signIn(registration.ticket(), owner.device().get(registration.publicKey())),
                owner.user(),
                "PASSKEY_FAILED");
    }

    private enum Fault {
        FOREIGN_ORIGIN,
        NO_USER_VERIFICATION,
        OTHER_HANDLE,
        NO_HANDLE
    }

    @ParameterizedTest
    @EnumSource(Fault.class)
    void aBadAssertionFails(Fault fault) throws Exception {
        Enrolled owner = enrolled("pk-bad");
        Enrolled other = enrolled("pk-bad-other");
        switch (fault) {
            case FOREIGN_ORIGIN -> owner.device().origin = "https://ergohub.example";
            case NO_USER_VERIFICATION -> owner.device().userVerified = false;
            case OTHER_HANDLE -> owner.device().userHandle = other.device().userHandle;
            case NO_HANDLE -> owner.device().userHandle = null;
        }

        refused(signInWith(owner.device()), owner.user(), "PASSKEY_FAILED");
        assertThat(passkeySessions(other.user())).isZero();
    }

    @Test
    void aCounterThatGoesBackwardsFails() throws Exception {
        Enrolled owner = enrolled("pk-clone");
        owner.device().counter = 10;
        signInWith(owner.device()).andExpect(status().isOk());
        owner.device().counter = 5;

        signInWith(owner.device())
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("PASSKEY_FAILED"));

        assertThat(passkeySessions(owner.user())).isEqualTo(1);
    }

    @ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(
            strings = {
                "null",
                "{}",
                "\"text\"",
                "{\"rawId\":\"!!\"}",
                "{\"id\":\"AAAA\",\"rawId\":\"AAAA\",\"type\":\"public-key\"}"
            })
    void anUnreadableCredentialFails(String credential) throws Exception {
        Ceremony ceremony = ceremony(signInOptions());

        signIn(ceremony.ticket(), credential)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("PASSKEY_FAILED"));
    }

    @Test
    void aPendingAccountIsToldSo() throws Exception {
        Enrolled owner = enrolled("pk-pending");
        User user = users.findById(owner.user().getId()).orElseThrow();
        user.setVerified(false);
        users.save(user);

        signInWith(owner.device())
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCOUNT_PENDING"));

        assertThat(passkeySessions(user)).isZero();
    }

    @Test
    void oneAddressIsLimited() throws Exception {
        for (int i = 0; i < 60; i++) {
            signInOptions().andExpect(status().isOk());
        }

        signInOptions()
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"));
        signIn("ticket", "{}").andExpect(status().isTooManyRequests());
    }

    @Test
    void thePasswordStillSignsIn() throws Exception {
        Enrolled owner = enrolled("pk-password");
        User user = users.findById(owner.user().getId()).orElseThrow();
        user.setPassword(passwords.encode("test-password"));
        users.save(user);

        mvc.perform(post("/api/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(
                                Map.of("username", owner.user().getUsername(), "password", "test-password"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").exists());
    }
}
