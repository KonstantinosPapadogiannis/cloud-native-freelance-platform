package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.ExternalIdentity;
import dit.hua.gr.backend.model.Passkey;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ExternalIdentityRepository;
import dit.hua.gr.backend.support.PasskeyTestBase;
import dit.hua.gr.backend.support.SoftwareAuthenticator;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.ResultActions;

/** Adding, renaming and removing passkeys from the account security page. */
class PasskeyManagementIT extends PasskeyTestBase {

    @Autowired
    ExternalIdentityRepository identities;

    private List<String> namesOf(User user) {
        return passkeys.findByUserIdOrderByCreatedAt(user.getId()).stream()
                .map(Passkey::getLabel)
                .toList();
    }

    private static void refused(ResultActions result, int statusCode, String code) throws Exception {
        result.andExpect(status().is(statusCode)).andExpect(jsonPath("$.code").value(code));
    }

    private void staleSignIn(String token) throws Exception {
        clock.advance(Duration.ofMinutes(11));
        mvc.perform(post("/api/session/activity").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isOk());
    }

    @Test
    void optionsAskForADiscoverableVerifiedCredentialAndExcludeKnownOnes() throws Exception {
        User user = createUser("pk-options", Role.CLIENT, true);
        String token = tokenFor(user);
        SoftwareAuthenticator device = authenticator();

        registrationOptions(token)
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.publicKey.rp.id").value("localhost"))
                .andExpect(jsonPath("$.publicKey.user.name").value(user.getUsername()))
                .andExpect(jsonPath("$.publicKey.authenticatorSelection.residentKey")
                        .value("required"))
                .andExpect(jsonPath("$.publicKey.authenticatorSelection.userVerification")
                        .value("required"));

        addPasskey(token, device, "Φορητός");

        registrationOptions(token)
                .andExpect(jsonPath("$.publicKey.excludeCredentials[0].id").value(device.credentialId()));
    }

    @ParameterizedTest
    @ValueSource(strings = {"CLIENT", "FREELANCER", "ADMIN"})
    void everyRoleAddsAPasskeyAndIsTold(String role) throws Exception {
        User user = createUser("pk-add", Role.valueOf(role), true);
        String token = tokenFor(user);

        addPasskey(token, authenticator(), "  Φορητός  ");

        overview(token)
                .andExpect(jsonPath("$.passkeys[0].name").value("Φορητός"))
                .andExpect(jsonPath("$.passkeys[0].createdAt").isNotEmpty())
                .andExpect(jsonPath("$.passkeys[0].lastUsedAt").doesNotExist())
                .andExpect(jsonPath("$.passkeys[0].credentialId").doesNotExist());
        assertThat(notices(user)).hasSize(1);
        assertThat(notices(user).get(0).getContent()).contains("Φορητός", APP + "/account/security");
    }

    @Test
    void addingAndRemovingNeedARecentSignInButRenamingDoesNot() throws Exception {
        User user = createUser("pk-stale", Role.CLIENT, true);
        String token = tokenFor(user);
        long id = addPasskey(token, authenticator(), "Φορητός");
        Ceremony earlier = ceremony(registrationOptions(token));
        staleSignIn(token);

        refused(registrationOptions(token), 403, "REAUTH_REQUIRED");
        refused(
                register(token, earlier.ticket(), "Άλλο", authenticator().create(earlier.publicKey())),
                403,
                "REAUTH_REQUIRED");
        refused(removePasskey(token, id), 403, "REAUTH_REQUIRED");
        rename(token, id, "Κινητό").andExpect(status().isNoContent());
        assertThat(namesOf(user)).containsExactly("Κινητό");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "reused",
                "expired",
                "other-session",
                "foreign-origin",
                "unverified",
                "unknown-ticket",
                "garbage",
                "null"
            })
    void aBadRegistrationSavesNothing(String fault) throws Exception {
        User user = createUser("pk-bad", Role.CLIENT, true);
        String token = tokenFor(user);
        SoftwareAuthenticator device = authenticator();
        Ceremony ceremony = ceremony(registrationOptions(token));
        String ticket = ceremony.ticket();
        String sender = token;
        switch (fault) {
            case "reused" ->
                register(token, ticket, "Πρώτο", authenticator().create(ceremony.publicKey()))
                        .andExpect(status().isCreated());
            case "expired" -> clock.advance(Duration.ofMinutes(6));
            case "other-session" -> sender = tokenFor(user);
            case "foreign-origin" -> device.origin = "https://evil.example";
            case "unverified" -> device.userVerified = false;
            case "unknown-ticket" -> ticket = "nonsense";
            default -> {}
        }
        String credential = switch (fault) {
            case "garbage" -> "{\"id\":\"x\"}";
            case "null" -> "null";
            default -> device.create(ceremony.publicKey());
        };
        int before = namesOf(user).size();

        refused(register(sender, ticket, "Δεύτερο", credential), 400, "PASSKEY_REGISTRATION_FAILED");

        assertThat(namesOf(user)).hasSize(before);
    }

    @Test
    void theSameCredentialIsNotAddedTwice() throws Exception {
        User first = createUser("pk-first", Role.CLIENT, true);
        User second = createUser("pk-second", Role.CLIENT, true);
        SoftwareAuthenticator device = authenticator();
        addPasskey(tokenFor(first), device, "Κλειδί");
        String token = tokenFor(second);
        Ceremony ceremony = ceremony(registrationOptions(token));

        refused(
                register(token, ceremony.ticket(), "Κλειδί", device.create(ceremony.publicKey())),
                409,
                "PASSKEY_ALREADY_REGISTERED");

        assertThat(namesOf(second)).isEmpty();
        assertThat(namesOf(first)).hasSize(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   ", "1234567890123456789012345678901234567890123456789012345678901"})
    void aBlankOrTooLongNameIsRefused(String name) throws Exception {
        User user = createUser("pk-name", Role.CLIENT, true);
        String token = tokenFor(user);
        Ceremony ceremony = ceremony(registrationOptions(token));

        refused(
                register(token, ceremony.ticket(), name, authenticator().create(ceremony.publicKey())),
                400,
                "VALIDATION_FAILED");
        long id = addPasskey(token, authenticator(), "Φορητός");
        refused(rename(token, id, name), 400, "VALIDATION_FAILED");
        assertThat(namesOf(user)).containsExactly("Φορητός");
    }

    @Test
    void aNameStaysOnOneLine() throws Exception {
        User user = createUser("pk-lines", Role.CLIENT, true);
        String token = tokenFor(user);
        long id = addPasskey(token, authenticator(), "Φορητός\r\n\r\nγραφείου");
        assertThat(namesOf(user)).containsExactly("Φορητός γραφείου");

        rename(token, id, "Κινητό\r\nνέα γραμμή\u2028τέλος\t").andExpect(status().isNoContent());
        assertThat(namesOf(user)).containsExactly("Κινητό νέα γραμμή τέλος");

        refused(rename(token, id, "\r\n\u2029"), 400, "VALIDATION_FAILED");
        assertThat(namesOf(user)).containsExactly("Κινητό νέα γραμμή τέλος");
    }

    @Test
    void anotherUsersPasskeyCannotBeTouched() throws Exception {
        User owner = createUser("pk-owner", Role.CLIENT, true);
        User intruder = createUser("pk-intruder", Role.CLIENT, true);
        long id = addPasskey(tokenFor(owner), authenticator(), "Φορητός");
        String token = tokenFor(intruder);

        refused(rename(token, id, "Δικό μου"), 404, "NOT_FOUND");
        refused(removePasskey(token, id), 404, "NOT_FOUND");
        assertThat(namesOf(owner)).containsExactly("Φορητός");
    }

    @Test
    void removalSignsOutOtherPasskeySessionsAndSendsAnEmail() throws Exception {
        User user = createUser("pk-remove", Role.CLIENT, true);
        String token = tokenFor(user);
        long id = addPasskey(token, authenticator(), "Φορητός");
        String opened = sessions.start(user, SessionMethod.PASSKEY);

        removePasskey(token, id).andExpect(status().isNoContent());

        assertThat(namesOf(user)).isEmpty();
        assertThat(notices(user)).hasSize(2);
        overview(opened).andExpect(status().isUnauthorized());
        overview(token).andExpect(status().isOk());
    }

    @Test
    void theOnlySignInMethodStays() throws Exception {
        User user = createUser("pk-last", Role.CLIENT, true);
        String token = tokenFor(user);
        long id = addPasskey(token, authenticator(), "Φορητός");
        user.setPassword(null);
        users.save(user);

        refused(removePasskey(token, id), 409, "LAST_SIGN_IN_METHOD");

        identities.save(new ExternalIdentity(
                user.getId(), SessionMethod.GITHUB, "gh-" + user.getUsername(), user.getEmail(), clock.instant()));
        mvc.perform(delete("/api/account/identities/github").header(HttpHeaders.AUTHORIZATION, bearer(token)))
                .andExpect(status().isNoContent());
        refused(removePasskey(token, id), 409, "LAST_SIGN_IN_METHOD");
        assertThat(namesOf(user)).hasSize(1);
    }

    @Test
    void signedOutVisitorsAreRefused() throws Exception {
        mvc.perform(post("/api/account/passkeys/options")).andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/account/passkeys/1")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/account/security")).andExpect(status().isUnauthorized());
    }
}
