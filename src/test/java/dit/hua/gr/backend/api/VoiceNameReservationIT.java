package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;

/**
 * Voice is given to usernames, and a username is free again once its account is deleted or renamed. A name on the list
 * can therefore not be taken by signing up, or the next person to ask for it would inherit voice. The list counts even
 * while voice is off, as here, because it is read again when voice is switched on.
 */
@TestPropertySource(properties = "app.voice.allowed-users=listed-voice, listed-by-admin")
class VoiceNameReservationIT extends ApiTestBase {

    @Test
    void signingUpCannotTakeANameThatHasVoice() throws Exception {
        String body = json.writeValueAsString(Map.of(
                "username", "listed-voice",
                "email", "listed-voice@example.test",
                "password", "s3cret-pass",
                "role", "CLIENT"));

        mvc.perform(post("/api/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("USERNAME_TAKEN"));

        assertThat(users.findByUsername("listed-voice")).isEmpty();
    }

    @Test
    void anAdminCanStillCreateTheAccount() throws Exception {
        User admin = createUser("reservation-admin", Role.ADMIN, true);
        String body = json.writeValueAsString(Map.of(
                "username", "listed-by-admin",
                "email", "listed-by-admin@example.test",
                "password", "s3cret-pass",
                "role", "FREELANCER"));

        mvc.perform(post("/api/user")
                        .header("Authorization", bearer(tokenFor(admin)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated());
    }
}
