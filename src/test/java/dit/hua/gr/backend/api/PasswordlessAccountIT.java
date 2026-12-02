package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.support.ApiTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/** Accounts created through a provider have no password; the password login treats them like a wrong one. */
class PasswordlessAccountIT extends ApiTestBase {

    @Test
    void passwordLoginFailsLikeAWrongPassword() throws Exception {
        User user = createUser("nopassword", Role.CLIENT, true);
        user.setPassword(null);
        users.save(user);

        mvc.perform(post("/api/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(
                                Map.of("username", user.getUsername(), "password", "anything-at-all"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"))
                .andExpect(jsonPath("$.detail").value("Invalid username or password"));
    }

    @Test
    void adminEmailChangeResetsEmailVerified() throws Exception {
        String admin = tokenFor(createUser("boss", Role.ADMIN, true));
        User user = createUser("verified", Role.CLIENT, true);
        user.setEmailVerified(true);
        user = users.save(user);

        update(admin, user, user.getEmail().toUpperCase());
        assertThat(users.findById(user.getId()).orElseThrow().isEmailVerified()).isTrue();

        update(admin, user, "moved-" + user.getEmail());
        assertThat(users.findById(user.getId()).orElseThrow().isEmailVerified()).isFalse();
    }

    private void update(String admin, User user, String email) throws Exception {
        mvc.perform(put("/api/user/" + user.getId())
                        .header("Authorization", bearer(admin))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(
                                Map.of("username", user.getUsername(), "email", email, "role", "CLIENT"))))
                .andExpect(status().isOk());
    }
}
