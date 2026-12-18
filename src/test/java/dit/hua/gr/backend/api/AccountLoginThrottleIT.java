package dit.hua.gr.backend.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.PasswordResetToken;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.PasswordResetTokenRepository;
import dit.hua.gr.backend.service.PasswordResetTokens;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/** A password spray from many addresses at one account is slowed; the per-address limit alone does not see it. */
@TestPropertySource(properties = {"app.login.account-free-failures=3", "app.login.max-failures-per-ten-minutes=5"})
class AccountLoginThrottleIT extends ApiTestBase {

    private static final AtomicInteger NEXT_ADDRESS = new AtomicInteger();

    @Autowired
    private PasswordEncoder encoder;

    @Autowired
    private PasswordResetTokenRepository resetTokens;

    @BeforeEach
    void stopTheClock() {
        clock.freeze();
    }

    private User account(String name, boolean verified) {
        User user = createUser(name, Role.CLIENT, verified);
        user.setPassword(encoder.encode("test-password"));
        return users.save(user);
    }

    /** Every call comes from a new address, as in a spray from a botnet. */
    private ResultActions login(String username, String password) throws Exception {
        int n = NEXT_ADDRESS.incrementAndGet();
        return loginFrom("10.9." + (n / 250) + "." + (n % 250 + 1), username, password);
    }

    private ResultActions loginFrom(String ip, String username, String password) throws Exception {
        String body = json.writeValueAsString(Map.of("username", username, "password", password));
        return mvc.perform(post("/api/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body)
                .with(request -> {
                    request.setRemoteAddr(ip);
                    return request;
                }));
    }

    private void failTimes(String username, int times) throws Exception {
        for (int i = 0; i < times; i++) {
            login(username, "wrong-password").andExpect(status().isUnauthorized());
        }
    }

    @Test
    void aSprayFromManyAddressesIsSlowedAfterTheFreeAttempts() throws Exception {
        User user = account("throttle-spray", true);

        failTimes(user.getUsername(), 4); // three free attempts and the one that opens the wait

        login(user.getUsername(), "wrong-password")
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "30"))
                .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"))
                .andExpect(jsonPath("$.retryAfterSeconds").value(30));
    }

    @Test
    void theRightPasswordInsideTheWaitIsRefusedToo() throws Exception {
        User user = account("throttle-right", true);
        failTimes(user.getUsername(), 4);

        login(user.getUsername(), "test-password")
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "30"));
    }

    @Test
    void afterTheWaitTheRightPasswordSignsInAndTheCountStartsAgain() throws Exception {
        User user = account("throttle-recover", true);
        failTimes(user.getUsername(), 4);

        clock.advance(Duration.ofSeconds(31));
        login(user.getUsername(), "test-password").andExpect(status().isOk());

        failTimes(user.getUsername(), 4);
        login(user.getUsername(), "wrong-password").andExpect(status().isTooManyRequests());
    }

    @Test
    void theNextWaitIsLongerWhenTheGuessesContinue() throws Exception {
        User user = account("throttle-double", true);
        failTimes(user.getUsername(), 4);

        clock.advance(Duration.ofSeconds(31));
        login(user.getUsername(), "wrong-password").andExpect(status().isUnauthorized());
        login(user.getUsername(), "wrong-password")
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Retry-After", "60"));
    }

    @Test
    void anUnknownNameAnswersExactlyLikeAKnownOne() throws Exception {
        User user = account("throttle-known", true);

        for (String name : new String[] {user.getUsername(), "throttle-ghost"}) {
            failTimes(name, 4);
            login(name, "wrong-password")
                    .andExpect(status().isTooManyRequests())
                    .andExpect(header().string("Retry-After", "30"))
                    .andExpect(jsonPath("$.code").value("TOO_MANY_REQUESTS"))
                    .andExpect(jsonPath("$.detail").value("Too many sign-in attempts"))
                    .andExpect(jsonPath("$.retryAfterSeconds").value(30));
        }
    }

    @Test
    void anotherAccountIsNotAffected() throws Exception {
        User victim = account("throttle-victim", true);
        User bystander = account("throttle-bystander", true);
        failTimes(victim.getUsername(), 4);

        login(bystander.getUsername(), "test-password").andExpect(status().isOk());
    }

    @Test
    void anAccountWaitingForApprovalClearsTheCountWithTheRightPassword() throws Exception {
        User pending = account("throttle-pending", false);
        failTimes(pending.getUsername(), 3);

        login(pending.getUsername(), "test-password").andExpect(status().isForbidden());

        failTimes(pending.getUsername(), 4);
    }

    @Test
    void signingInWithAPasskeyDoesNotGoThroughTheThrottle() throws Exception {
        User user = account("throttle-passkey", true);
        failTimes(user.getUsername(), 4);
        login(user.getUsername(), "wrong-password").andExpect(status().isTooManyRequests());

        // The passkey ceremony takes no username, so a spray at the password cannot slow it.
        mvc.perform(post("/api/public/passkeys/options")).andExpect(status().isOk());
    }

    /** The address limit is 5 here: thirty refusals from one address would exhaust it if they counted. */
    @Test
    void aRefusedAttemptDoesNotUseUpTheAddressBudget() throws Exception {
        User user = account("throttle-budget", true);
        failTimes(user.getUsername(), 4);

        for (int i = 0; i < 30; i++) {
            loginFrom("10.8.0.1", user.getUsername(), "wrong-password").andExpect(status().isTooManyRequests());
        }
        clock.advance(Duration.ofSeconds(31));
        loginFrom("10.8.0.1", user.getUsername(), "test-password").andExpect(status().isOk());
    }

    /** A reset link is sent to the mailbox, so using it proves the owner is here: the wait ends with it. */
    @Test
    void settingANewPasswordByEmailEndsTheWait() throws Exception {
        User user = account("throttle-reset", true);
        failTimes(user.getUsername(), 4);
        login(user.getUsername(), "test-password").andExpect(status().isTooManyRequests());

        String link = "throttle-reset-link-" + user.getId();
        resetTokens.save(new PasswordResetToken(
                user, PasswordResetTokens.hash(link), Instant.now().plusSeconds(600)));
        mvc.perform(post("/api/password/reset")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("token", link, "password", "a-brand-new-password"))))
                .andExpect(status().isNoContent());

        login(user.getUsername(), "a-brand-new-password").andExpect(status().isOk());
    }
}
