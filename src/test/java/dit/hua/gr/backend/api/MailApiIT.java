package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.MailRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;

class MailApiIT extends ApiTestBase {

    @Autowired
    MailRepository mails;

    @ParameterizedTest
    @CsvSource({
        "/api/mail/all,true",
        "/api/mail/sent,true",
        "/api/mail/failed,false",
        "/api/mail/user/reader@example.test,true"
    })
    void mailHistoryNeverCarriesTheText(String path, boolean sent) throws Exception {
        User admin = createUser("admin", Role.ADMIN, true);
        mails.deleteAll();
        Mail mail = new Mail("reader@example.test", "Subject line", "PRIVATE-BODY", MailType.VERIFICATION);
        mail.setSent(sent);
        mails.save(mail);

        String body = mvc.perform(get(path).header("Authorization", bearer(tokenFor(admin))))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(body).doesNotContain("PRIVATE-BODY");
        JsonNode row = json.readTree(body).get(0);
        assertThat(row.fieldNames())
                .toIterable()
                .containsExactlyInAnyOrder("recipient", "subject", "mailType", "sentAt", "sent");
        assertThat(row.get("recipient").asText()).isEqualTo("reader@example.test");
        assertThat(row.get("subject").asText()).isEqualTo("Subject line");
        assertThat(row.get("mailType").asText()).isEqualTo("VERIFICATION");
        assertThat(row.get("sent").asBoolean()).isEqualTo(sent);
    }
}
