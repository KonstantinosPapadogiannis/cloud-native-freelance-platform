package dit.hua.gr.backend.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.MailRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.test.context.TestPropertySource;

/** The mail sender comes from spring.mail.*; the test profile points it at a closed port. */
@TestPropertySource(properties = {"MAIL_USERNAME=legacy@example.test", "MAIL_PASSWORD=legacy-test-value"})
class MailConfigIT extends ApiTestBase {

    @Autowired
    JavaMailSender sender;

    @Autowired
    MailRepository mails;

    @Test
    void senderComesFromTheProperties() {
        JavaMailSenderImpl impl = (JavaMailSenderImpl) sender;
        assertEquals("localhost", impl.getHost());
        assertEquals(1, impl.getPort());
        assertEquals("UTF-8", impl.getDefaultEncoding());
        assertEquals("false", impl.getJavaMailProperties().getProperty("mail.debug"));
        for (String key : List.of("mail.smtp.connectiontimeout", "mail.smtp.timeout", "mail.smtp.writetimeout")) {
            assertEquals("5000", impl.getJavaMailProperties().getProperty(key), key);
        }
    }

    @Test
    void legacyCredentialVariablesStillApply() {
        JavaMailSenderImpl impl = (JavaMailSenderImpl) sender;
        assertEquals("legacy@example.test", impl.getUsername());
        assertEquals("legacy-test-value", impl.getPassword());
    }

    @Test
    void approvalSucceedsWhenSmtpIsDown() throws Exception {
        User admin = createUser("mail-admin", Role.ADMIN, true);
        User pending = createUser("mail-pending", Role.FREELANCER, false);

        mvc.perform(put("/api/user/" + pending.getUsername() + "/verify")
                        .header("Authorization", bearer(tokenFor(admin)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"verified\":true,\"reason\":\"ok\"}"))
                .andExpect(status().isOk());

        assertTrue(users.findById(pending.getId()).orElseThrow().isVerified());
        List<Mail> sent = mails.findAll().stream()
                .filter(m -> m.getRecipient().equals(pending.getEmail()))
                .toList();
        assertEquals(1, sent.size());
        assertFalse(sent.get(0).isSent());
    }
}
