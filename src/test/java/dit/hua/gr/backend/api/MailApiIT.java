package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.repository.MailRepository;
import dit.hua.gr.backend.service.EmailService;
import dit.hua.gr.backend.support.ApiTestBase;
import java.net.URI;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

class MailApiIT extends ApiTestBase {

    private static final LocalDateTime T0 = LocalDateTime.of(2026, 12, 2, 10, 0);

    @Autowired
    MailRepository mails;

    @Autowired
    EmailService emailService;

    @MockitoBean
    JavaMailSender mailSender;

    private String admin;

    @BeforeEach
    void cleanHistory() {
        mails.deleteAll();
        admin = bearer(tokenFor(createUser("admin", Role.ADMIN, true)));
    }

    private Mail save(String recipient, MailType type, boolean sent, LocalDateTime sentAt) {
        Mail mail = new Mail(recipient, "Subject " + recipient, "PRIVATE-BODY", type);
        mail.setSent(sent);
        mail.setSentAt(sentAt);
        return mails.save(mail);
    }

    private JsonNode history(String query) throws Exception {
        String body = mvc.perform(get(URI.create("/api/mail" + query)).header("Authorization", admin))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat(body).doesNotContain("PRIVATE-BODY");
        return json.readTree(body);
    }

    private static List<String> recipients(JsonNode page) {
        List<String> out = new ArrayList<>();
        page.get("items").forEach(row -> out.add(row.get("recipient").asText()));
        return out;
    }

    @Test
    void historyIsNewestFirstAndPaged() throws Exception {
        save("t1@example.test", MailType.VERIFICATION, true, T0);
        save("t3@example.test", MailType.VERIFICATION, true, T0.plusMinutes(2));
        save("t2@example.test", MailType.VERIFICATION, true, T0.plusMinutes(1));

        JsonNode first = history("?page=0&size=2");
        assertThat(recipients(first)).containsExactly("t3@example.test", "t2@example.test");
        assertThat(first.get("total").asLong()).isEqualTo(3);
        assertThat(first.get("totalPages").asInt()).isEqualTo(2);

        assertThat(recipients(history("?page=1&size=2"))).containsExactly("t1@example.test");
    }

    @Test
    void mailHistoryNeverCarriesTheText() throws Exception {
        save("reader@example.test", MailType.VERIFICATION, true, T0);

        JsonNode row = history("").get("items").get(0);

        assertThat(row.fieldNames())
                .toIterable()
                .containsExactlyInAnyOrder("id", "recipient", "subject", "mailType", "sentAt", "sent");
        assertThat(row.get("subject").asText()).isEqualTo("Subject reader@example.test");
        assertThat(row.get("mailType").asText()).isEqualTo("VERIFICATION");
        assertThat(row.get("sent").asBoolean()).isTrue();
    }

    @Test
    void sentAtCarriesItsZone() throws Exception {
        Mail saved = save("reader@example.test", MailType.VERIFICATION, true, T0);

        String sentAt = history("").get("items").get(0).get("sentAt").asText();

        assertThat(sentAt)
                .endsWith("Z")
                .isEqualTo(saved.getSentAt()
                        .atZone(ZoneId.systemDefault())
                        .toInstant()
                        .toString());
    }

    @ParameterizedTest
    @CsvSource({
        "?status=failed,1",
        "?status=sent,2",
        "?recipient=READER,2",
        "?recipient=@example,3",
        "?type=PASSWORD_RESET,1",
        "?recipient=other&status=failed,0",
        "?recipient=%20%20,3"
    })
    void filtersEachWay(String query, int expected) throws Exception {
        save("reader@example.test", MailType.VERIFICATION, true, T0);
        save("reader@example.test", MailType.PASSWORD_RESET, false, T0.plusMinutes(1));
        save("other@example.test", MailType.SECURITY_NOTIFICATION, true, T0.plusMinutes(2));

        JsonNode page = history(query);

        assertThat(page.get("items").size()).isEqualTo(expected);
        assertThat(page.get("total").asLong()).isEqualTo(expected);
    }

    // An admin typing % or _ means the character itself, not a LIKE wildcard; a backslash is literal too.
    @ParameterizedTest
    @CsvSource({
        "?recipient=a_b, a_b@example.test",
        "?recipient=_, a_b@example.test",
        "?recipient=100%25, 100%off@example.test",
        "?recipient=%25, 100%off@example.test",
        "?recipient=k%5Cs, back\\slash@example.test"
    })
    void recipientWildcardsMatchLiterally(String query, String expected) throws Exception {
        for (String r : List.of(
                "a_b@example.test",
                "axb@example.test",
                "100%off@example.test",
                "100xoff@example.test",
                "back\\slash@example.test")) {
            save(r, MailType.VERIFICATION, true, T0);
        }

        assertThat(recipients(history(query))).containsExactly(expected);
    }

    @ParameterizedTest
    @CsvSource({"?page=-1", "?size=0", "?size=51", "?status=bogus", "?type=NOPE"})
    void rejectsBadInput(String query) throws Exception {
        mvc.perform(get(URI.create("/api/mail" + query)).header("Authorization", admin))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }

    @Test
    void resetLinkNeverReachesTheHistory() throws Exception {
        String token = "tok-SECRET-123";
        doNothing().when(mailSender).send(any(SimpleMailMessage.class));
        emailService.sendPasswordResetEmail("reader@example.test", "reader", token);
        doThrow(new MailSendException("link: https://ergohub.test/reset-password?token=" + token))
                .when(mailSender)
                .send(any(SimpleMailMessage.class));
        emailService.sendPasswordResetEmail("reader@example.test", "reader", token);

        String body = mvc.perform(get(URI.create("/api/mail")).header("Authorization", admin))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        JsonNode items = json.readTree(body).get("items");
        assertThat(items).hasSize(2);
        assertThat(items)
                .allSatisfy(row -> assertThat(row.get("mailType").asText()).isEqualTo("PASSWORD_RESET"));
        assertThat(items.findValuesAsText("sent")).containsExactlyInAnyOrder("true", "false");
        assertThat(body).doesNotContain(token).doesNotContain("reset-password").doesNotContain("token=");
        assertThat(mails.findAll())
                .allSatisfy(mail -> assertThat(mail.getContent()).doesNotContain(token));
    }
}
