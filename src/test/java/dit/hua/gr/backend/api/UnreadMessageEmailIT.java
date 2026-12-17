package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.MailRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.service.UnreadMessageEmailJob;
import dit.hua.gr.backend.support.ApiTestBase;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** One email per conversation about messages left unread, never holding what was written. */
class UnreadMessageEmailIT extends ApiTestBase {

    @MockitoBean
    JavaMailSender mailSender;

    @Autowired
    UnreadMessageEmailJob job;

    @Autowired
    MailRepository mails;

    @Autowired
    JdbcTemplate jdbc;

    @MockitoSpyBean
    UserRepository userSpy;

    User client, freelancer;
    Project project;

    @BeforeEach
    void setUp() {
        client = createUser("client", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
        project = createProject(client, ProjectStatus.IN_PROGRESS);
        project.setFreelancer(freelancer);
        project = projects.save(project);
    }

    private void say(User from, String text) throws Exception {
        mvc.perform(post("/api/chat/" + project.getId() + "/send")
                        .header("Authorization", bearer(tokenFor(from)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"" + text + "\"}"))
                .andExpect(status().isOk());
    }

    private void read(User reader) throws Exception {
        mvc.perform(post("/api/chat/" + project.getId() + "/read").header("Authorization", bearer(tokenFor(reader))))
                .andExpect(status().is2xxSuccessful());
    }

    private void sweepAfter(int minutes) {
        clock.advance(Duration.ofMinutes(minutes));
        job.sendDue();
    }

    private List<Mail> mailsTo(User u) {
        return mails.findAll().stream()
                .filter(m -> m.getMailType() == MailType.CHAT_UNREAD)
                .filter(m -> m.getRecipient().equals(u.getEmail()))
                .toList();
    }

    @Test
    void noEmailBefore15Minutes() throws Exception {
        say(client, "hi");
        sweepAfter(14);
        assertThat(mailsTo(freelancer)).isEmpty();
    }

    @Test
    void oneEmailPerConversationAfter15Minutes() throws Exception {
        say(client, "one");
        say(client, "two");
        say(client, "three");
        sweepAfter(16);
        job.sendDue();

        assertThat(mailsTo(freelancer)).hasSize(1);
        assertThat(mailsTo(client)).isEmpty();
        Mail mail = mailsTo(freelancer).get(0);
        assertThat(mail.getSubject()).isEqualTo("Έχεις αδιάβαστο μήνυμα στο ErgoHub");
        assertThat(mail.getContent())
                .contains(client.getUsername(), project.getTitle())
                .contains(
                        "/freelancer/messages?project=" + project.getId() + "&freelancer=" + freelancer.getUsername());
        assertThat(mail.isSent()).isTrue();
    }

    @Test
    void theClientIsLinkedToTheSameConversation() throws Exception {
        say(freelancer, "hi");
        sweepAfter(16);
        assertThat(mailsTo(client))
                .singleElement()
                .satisfies(m -> assertThat(m.getContent())
                        .contains("/client/messages?project=" + project.getId() + "&freelancer="
                                + freelancer.getUsername()));
    }

    @Test
    void noSecondEmailWhileTheFirstBatchIsUnread() throws Exception {
        say(client, "one");
        sweepAfter(16);
        say(client, "two");
        sweepAfter(16);
        assertThat(mailsTo(freelancer)).hasSize(1);
    }

    @Test
    void emailAgainAfterTheThreadWasReadAndANewMessageWaits() throws Exception {
        say(client, "one");
        sweepAfter(16);
        read(freelancer);
        say(client, "two");
        sweepAfter(16);
        assertThat(mailsTo(freelancer)).hasSize(2);
    }

    @Test
    void readMessagesSendNothing() throws Exception {
        say(client, "one");
        read(freelancer);
        sweepAfter(16);
        assertThat(mailsTo(freelancer)).isEmpty();
    }

    @Test
    void optedOutAndRevokedRecipientsGetNothing() throws Exception {
        setChatEmail(freelancer, false);
        say(client, "while off");
        sweepAfter(16);
        assertThat(mailsTo(freelancer)).isEmpty();

        // Switching it back on does not mail the old message, and does not stay silent for a new one.
        setChatEmail(freelancer, true);
        job.sendDue();
        assertThat(mailsTo(freelancer)).isEmpty();
        say(client, "after");
        sweepAfter(16);
        assertThat(mailsTo(freelancer)).hasSize(1);

        say(freelancer, "reply");
        client = users.findById(client.getId()).orElseThrow();
        client.setVerified(false);
        users.save(client);
        sweepAfter(16);
        assertThat(mailsTo(client)).isEmpty();
    }

    @Test
    void neitherSubjectNorBodyHoldsTheMessageOrFileName() throws Exception {
        mvc.perform(multipart("/api/chat/" + project.getId() + "/send")
                        .file(new MockMultipartFile(
                                "file",
                                "secret-contract.pdf",
                                MediaType.APPLICATION_PDF_VALUE,
                                "%PDF-1.7 x".getBytes(StandardCharsets.US_ASCII)))
                        .param("content", "my private words")
                        .header("Authorization", bearer(tokenFor(client))))
                .andExpect(status().isOk());
        sweepAfter(16);

        Mail mail = mailsTo(freelancer).get(0);
        assertThat(mail.getSubject()).doesNotContain(client.getUsername(), project.getTitle());
        assertThat(mail.getSubject() + mail.getContent()).doesNotContain("private words", "secret-contract");
    }

    @Test
    void lineBreaksInAProjectTitleCannotAddLinesToTheEmail() throws Exception {
        project.setTitle("Site\r\n\r\nΔιάβασέ το εδώ:\u2028http://evil.test");
        projects.save(project);
        say(client, "hello");
        sweepAfter(16);

        assertThat(mailsTo(freelancer))
                .singleElement()
                .satisfies(mail ->
                        assertThat(mail.getContent()).contains("Project: Site Διάβασέ το εδώ: http://evil.test\n"));
    }

    private void smtpDown() {
        doThrow(new MailSendException("down")).when(mailSender).send(any(SimpleMailMessage.class));
    }

    private void smtpUp() {
        doNothing().when(mailSender).send(any(SimpleMailMessage.class));
    }

    @Test
    void aFailedSendIsRetriedAfterAPause() throws Exception {
        say(client, "one");
        smtpDown();
        sweepAfter(16);
        job.sendDue();
        assertThat(mailsTo(freelancer)).hasSize(1);

        smtpUp();
        sweepAfter(2);
        assertThat(mailsTo(freelancer)).extracting(Mail::isSent).containsExactlyInAnyOrder(false, true);
    }

    @Test
    void anOutageOfAFewMinutesLosesNothing() throws Exception {
        say(client, "one");
        smtpDown();
        sweepAfter(16);
        for (int minute = 0; minute < 5; minute++) {
            sweepAfter(1);
        }
        smtpUp();
        for (int minute = 0; minute < 15; minute++) {
            sweepAfter(1);
        }
        assertThat(mailsTo(freelancer)).filteredOn(Mail::isSent).hasSize(1);
    }

    @Test
    void sendingStopsAfterTheLastRetryAndALaterMessageIsStillAnnounced() throws Exception {
        say(client, "one");
        smtpDown();
        sweepAfter(16);
        for (int pause : new int[] {2, 10, 30, 120, 360, 1440}) {
            sweepAfter(pause);
        }
        assertThat(mailsTo(freelancer)).hasSize(6).noneMatch(Mail::isSent);

        smtpUp();
        say(client, "two");
        sweepAfter(16);
        assertThat(mailsTo(freelancer)).filteredOn(Mail::isSent).hasSize(1);
    }

    @Test
    void aNewerMessageWaitsForTheRetryInsteadOfGoingAlone() throws Exception {
        say(client, "one");
        smtpDown();
        sweepAfter(16);
        sweepAfter(2);
        smtpUp();
        say(client, "two");
        // "one" waits ten minutes for its third attempt, and "two" with it.
        job.sendDue();
        clock.advance(Duration.ofMinutes(9));
        job.sendDue();
        assertThat(mailsTo(freelancer)).hasSize(2);
        sweepAfter(7);
        assertThat(mailsTo(freelancer)).filteredOn(Mail::isSent).hasSize(1);
        sweepAfter(60);
        assertThat(mailsTo(freelancer)).hasSize(3);
    }

    @Test
    void aCrashWhileSendingIsRetriedWhenTheAttemptExpires() throws Exception {
        say(client, "one");
        // An Error is not handled anywhere on the way, as when the process dies between claiming and sending.
        doThrow(new Error("killed")).doNothing().when(mailSender).send(any(SimpleMailMessage.class));
        clock.advance(Duration.ofMinutes(16));
        assertThatThrownBy(job::sendDue).isInstanceOf(Error.class);
        job.sendDue();
        assertThat(mailsTo(freelancer)).isEmpty();

        sweepAfter(6);
        sweepAfter(60);
        assertThat(mailsTo(freelancer)).extracting(Mail::isSent).containsExactly(true);
    }

    @Test
    void aSecondRunDuringASendAddsNoEmail() throws Exception {
        say(client, "one");
        AtomicInteger sends = new AtomicInteger();
        doAnswer(invocation -> {
                    if (sends.incrementAndGet() == 1) {
                        // Old enough at once: the job's clock is ahead of the one that stamps messages.
                        say(client, "two");
                        job.sendDue();
                    }
                    return null;
                })
                .when(mailSender)
                .send(any(SimpleMailMessage.class));
        sweepAfter(16);
        job.sendDue();
        assertThat(sends).hasValue(1);
        assertThat(mailsTo(freelancer)).hasSize(1);
    }

    private void setChatEmail(User u, boolean on) throws Exception {
        mvc.perform(put("/api/me/notification-settings")
                        .header("Authorization", bearer(tokenFor(u)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"chatEmail\":" + on + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.chatEmail").value(on));
    }

    private void expectChatEmail(User u, boolean on) throws Exception {
        mvc.perform(get("/api/me/notification-settings").header("Authorization", bearer(tokenFor(u))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.chatEmail").value(on));
    }

    @Test
    void changingThePreferenceKeepsWhatChangedMeanwhile() throws Exception {
        String token = tokenFor(client);
        // Someone else writes to the account right after every read of it.
        AtomicInteger writes = new AtomicInteger();
        doAnswer(invocation -> {
                    Object found = userSpy.findById(client.getId());
                    jdbc.update(
                            "update users set verification_reason = ? where id = ?",
                            "write " + writes.incrementAndGet(),
                            client.getId());
                    return found;
                })
                .when(userSpy)
                .findByUsername(client.getUsername());

        mvc.perform(put("/api/me/notification-settings")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"chatEmail\":false}"))
                .andExpect(status().isOk());

        assertThat(jdbc.queryForMap(
                        "select verification_reason, chat_email_enabled from users where id = ?", client.getId()))
                .containsEntry("VERIFICATION_REASON", "write " + writes.get())
                .containsEntry("CHAT_EMAIL_ENABLED", false);
    }

    @Test
    void settingsReadAndChangeOwnPreferenceOnly() throws Exception {
        expectChatEmail(client, true);
        expectChatEmail(freelancer, true);
        setChatEmail(client, false);
        expectChatEmail(client, false);
        expectChatEmail(freelancer, true);

        mvc.perform(put("/api/me/notification-settings")
                        .header("Authorization", bearer(tokenFor(client)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/me/notification-settings")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/me/notification-settings")
                        .header("Authorization", bearer(tokenFor(createUser("admin", Role.ADMIN, true)))))
                .andExpect(status().isForbidden());
    }
}
