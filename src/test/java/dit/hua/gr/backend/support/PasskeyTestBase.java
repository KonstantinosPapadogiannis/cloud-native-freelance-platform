package dit.hua.gr.backend.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.MailRepository;
import dit.hua.gr.backend.repository.PasskeyRepository;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/** The passkey endpoints of a signed-in user, driven by a {@link SoftwareAuthenticator}. */
public abstract class PasskeyTestBase extends ApiTestBase {

    protected static final String APP = "http://localhost:3000";

    @Autowired
    protected PasskeyRepository passkeys;

    @Autowired
    private MailRepository mails;

    @Autowired
    @Qualifier("securityMailExecutor")
    private ThreadPoolTaskExecutor mailExecutor;

    /** The ticket and the options of one ceremony. */
    protected record Ceremony(String ticket, JsonNode publicKey) {}

    @AfterEach
    void releaseTheClock() {
        clock.reset();
    }

    protected static SoftwareAuthenticator authenticator() {
        return new SoftwareAuthenticator(APP, "localhost");
    }

    protected Ceremony ceremony(ResultActions options) throws Exception {
        MvcResult result = options.andExpect(status().isOk()).andReturn();
        JsonNode body = json.readTree(result.getResponse().getContentAsString());
        return new Ceremony(body.path("ticket").asText(), body.path("publicKey"));
    }

    protected ResultActions registrationOptions(String token) throws Exception {
        return mvc.perform(post("/api/account/passkeys/options").header(HttpHeaders.AUTHORIZATION, bearer(token)));
    }

    protected ResultActions register(String token, String ticket, String name, String credential) throws Exception {
        String body = json.writeValueAsString(
                Map.of("ticket", ticket, "name", name, "credential", json.readTree(credential)));
        return mvc.perform(post("/api/account/passkeys")
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    /** Adds the authenticator's credential to the signed-in account and returns its id. */
    protected long addPasskey(String token, SoftwareAuthenticator device, String name) throws Exception {
        Ceremony ceremony = ceremony(registrationOptions(token));
        MvcResult result = register(token, ceremony.ticket(), name, device.create(ceremony.publicKey()))
                .andExpect(status().isCreated())
                .andReturn();
        return json.readTree(result.getResponse().getContentAsString())
                .path("id")
                .asLong();
    }

    protected ResultActions rename(String token, long id, String name) throws Exception {
        return mvc.perform(put("/api/account/passkeys/" + id)
                .header(HttpHeaders.AUTHORIZATION, bearer(token))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("name", name))));
    }

    protected ResultActions removePasskey(String token, long id) throws Exception {
        return mvc.perform(delete("/api/account/passkeys/" + id).header(HttpHeaders.AUTHORIZATION, bearer(token)));
    }

    protected ResultActions overview(String token) throws Exception {
        return mvc.perform(get("/api/account/security").header(HttpHeaders.AUTHORIZATION, bearer(token)));
    }

    /** The security notices sent to this user, after the mail thread has caught up. */
    protected List<Mail> notices(User user) throws Exception {
        mailExecutor.submit(() -> {}).get(5, TimeUnit.SECONDS);
        return mails.findByRecipientOrderBySentAtDesc(user.getEmail()).stream()
                .filter(m -> m.getMailType() == MailType.SECURITY_NOTIFICATION)
                .toList();
    }
}
