package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.MinioService;
import dit.hua.gr.backend.service.NotificationService;
import dit.hua.gr.backend.support.ApiTestBase;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.ResultActions;

/** One file per message, readable by exactly those who may read the message. */
class ChatAttachmentApiIT extends ApiTestBase {

    private static final byte[] PDF = "%PDF-1.7 test".getBytes(StandardCharsets.US_ASCII);

    @MockitoSpyBean
    MinioService minio;

    @MockitoSpyBean
    NotificationService notifications;

    @Autowired
    JdbcTemplate jdbc;

    User admin, client, freelancer, stranger;
    Project project;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
        stranger = createUser("stranger", Role.FREELANCER, true);
        project = inProgress();
    }

    private Project inProgress() {
        Project p = createProject(client, ProjectStatus.IN_PROGRESS);
        p.setFreelancer(freelancer);
        return projects.save(p);
    }

    private static MockMultipartFile file(String name, byte[] bytes) {
        return new MockMultipartFile("file", name, MediaType.APPLICATION_OCTET_STREAM_VALUE, bytes);
    }

    private ResultActions send(User u, Project p, MockMultipartFile f, String content) throws Exception {
        var request = multipart("/api/chat/" + p.getId() + "/send").file(f);
        if (content != null) {
            request.param("content", content);
        }
        return mvc.perform(request.header("Authorization", bearer(tokenFor(u))));
    }

    private long sent(User u, MockMultipartFile f) throws Exception {
        String body = send(u, project, f, null)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return json.readTree(body).get("id").asLong();
    }

    private ResultActions download(User u, Project p, long messageId) throws Exception {
        return mvc.perform(get("/api/chat/" + p.getId() + "/attachments/" + messageId)
                .header("Authorization", bearer(tokenFor(u))));
    }

    private void expectNoMessages() throws Exception {
        mvc.perform(get("/api/chat/" + project.getId() + "/messages").header("Authorization", bearer(tokenFor(client))))
                .andExpect(jsonPath("$.length()").value(0));
        verify(minio, never()).uploadAttachment(any(), any(), any());
    }

    private void expectRejected(MockMultipartFile f) throws Exception {
        send(client, project, f, "see this")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_ATTACHMENT"));
        expectNoMessages();
    }

    /** Browsers turn the line breaks of a multipart field into CRLF; the stored caption must match what was typed. */
    @Test
    void captionLineBreaksAreStoredAsTyped() throws Exception {
        send(client, project, file("proposal.pdf", PDF), "first\r\nsecond")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("first\nsecond"));
        // 2000 characters as typed, although longer on the wire.
        send(client, project, file("proposal.pdf", PDF), "a\r\n".repeat(999) + "bc")
                .andExpect(status().isOk());
    }

    @Test
    void bothParticipantsDownloadAnAttachment() throws Exception {
        send(client, project, file("proposal.pdf", PDF), "the proposal")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("the proposal"))
                .andExpect(jsonPath("$.attachment.name").value("proposal.pdf"))
                .andExpect(jsonPath("$.attachment.type").value("application/pdf"))
                .andExpect(jsonPath("$.attachment.size").value(PDF.length));
        long id = sent(freelancer, file("reply.pdf", PDF));

        for (User u : new User[] {client, freelancer}) {
            download(u, project, id)
                    .andExpect(status().isOk())
                    .andExpect(header().string(
                                    HttpHeaders.CONTENT_DISPOSITION,
                                    org.hamcrest.Matchers.allOf(
                                            org.hamcrest.Matchers.startsWith("attachment;"),
                                            org.hamcrest.Matchers.containsString("reply.pdf"))))
                    .andExpect(header().string(HttpHeaders.CONTENT_TYPE, "application/pdf"))
                    .andExpect(header().string("X-Content-Type-Options", "nosniff"));
        }
    }

    @Test
    void aTextMessageHasNoAttachment() throws Exception {
        mvc.perform(post("/api/chat/" + project.getId() + "/send")
                        .header("Authorization", bearer(tokenFor(client)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"hi\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.attachment").value(org.hamcrest.Matchers.nullValue()));
    }

    @Test
    void unrelatedUserAndAdminCannotDownload() throws Exception {
        long id = sent(client, file("a.pdf", PDF));
        download(stranger, project, id).andExpect(status().isForbidden());
        download(admin, project, id).andExpect(status().isForbidden());
        mvc.perform(get("/api/chat/" + project.getId() + "/attachments/" + id)).andExpect(status().isUnauthorized());
    }

    @Test
    void aMessageIdOfAnotherConversationIsNotFound() throws Exception {
        long id = sent(client, file("a.pdf", PDF));
        download(client, inProgress(), id).andExpect(status().isNotFound());
        download(client, project, 999999).andExpect(status().isNotFound());
    }

    @Test
    void renamedExecutableIsRejected() throws Exception {
        expectRejected(file("invoice.pdf", new byte[] {'M', 'Z', 0, 3, 0, 0, 0, 4}));
    }

    @Test
    void fileOver5MbIsRejected() throws Exception {
        byte[] big = new byte[5 * 1024 * 1024 + 1];
        System.arraycopy(PDF, 0, big, 0, PDF.length);
        expectRejected(file("big.pdf", big));
    }

    @Test
    void unsupportedExtensionIsRejected() throws Exception {
        expectRejected(file("run.exe", PDF));
        expectRejected(file("noextension", PDF));
        expectRejected(file("empty.pdf", new byte[0]));
    }

    @Test
    void textOver2000CharactersIsRejectedWithTheFile() throws Exception {
        send(client, project, file("a.pdf", PDF), "x".repeat(2001))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        expectNoMessages();
    }

    @Test
    void fileNameIsSanitised() throws Exception {
        String body = send(client, project, file("../../\"Πρόταση\"\r\n.pdf", PDF), null)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        var message = json.readTree(body);
        String name = message.at("/attachment/name").asText();
        assertThat(name).isEqualTo("\"Πρόταση\".pdf");
        download(client, project, message.get("id").asLong())
                .andExpect(header().string(
                                HttpHeaders.CONTENT_DISPOSITION,
                                org.hamcrest.Matchers.containsString("filename*=UTF-8''%22%CE%A0")));

        send(client, project, file("a".repeat(300) + ".pdf", PDF), null)
                .andExpect(jsonPath("$.attachment.name").value("a".repeat(116) + ".pdf"));
    }

    @Test
    void aRolledBackMessageLeavesNoStoredObject() throws Exception {
        doThrow(new IllegalStateException("boom")).when(notifications).notifyNewMessage(any(), any(), any());

        send(client, project, file("a.pdf", PDF), null).andExpect(status().isInternalServerError());

        verify(minio).deleteQuietly(startsWith("chat/" + project.getId() + "/"));
    }

    @Test
    void closedConversationRejectsTheFile() throws Exception {
        project.setProjectStatus(ProjectStatus.COMPLETED);
        projects.save(project);

        send(client, project, file("late.pdf", PDF), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CHAT_UNAVAILABLE"));
        expectNoMessages();
    }

    @Test
    void attachmentOnlyMessageShowsItsNameInTheInbox() throws Exception {
        sent(client, file("brief.pdf", PDF));
        mvc.perform(get("/api/conversations").header("Authorization", bearer(tokenFor(freelancer))))
                .andExpect(jsonPath("$[0].lastMessage").value(""))
                .andExpect(jsonPath("$[0].lastAttachmentName").value("brief.pdf"));
    }

    private int report() throws Exception {
        String response = mvc.perform(post("/api/report")
                        .header("Authorization", bearer(tokenFor(freelancer)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"projectId\":" + project.getId() + ",\"reason\":\"x\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return json.readTree(response).get("id").asInt();
    }

    private ResultActions adminDownload(User u, int reportId, long messageId) throws Exception {
        return mvc.perform(get("/api/report/" + reportId + "/attachments/" + messageId)
                .header("Authorization", bearer(tokenFor(u))));
    }

    @Test
    void adminReadsTheAttachmentThroughAnOpenReportAndItIsRecorded() throws Exception {
        long id = sent(client, file("evidence.pdf", PDF));
        int reportId = report();

        adminDownload(admin, reportId, id).andExpect(status().isOk());
        adminDownload(client, reportId, id).andExpect(status().isForbidden());

        assertThat(jdbc.queryForList(
                        "SELECT message_id FROM report_chat_access WHERE report_id = ? AND page IS NULL",
                        Long.class,
                        reportId))
                .containsExactly(id);
    }

    @Test
    void aReportDoesNotOpenAnotherConversationsAttachment() throws Exception {
        Project other = inProgress();
        String body = send(client, other, file("other.pdf", PDF), null)
                .andReturn()
                .getResponse()
                .getContentAsString();
        adminDownload(admin, report(), json.readTree(body).get("id").asLong()).andExpect(status().isNotFound());
    }

    @Test
    void closedReportDoesNotOpenAttachments() throws Exception {
        long id = sent(client, file("evidence.pdf", PDF));
        int reportId = report();
        mvc.perform(put("/api/report/" + reportId)
                        .header("Authorization", bearer(tokenFor(admin)))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"RESOLVED\",\"reporterReply\":\"Reply\"}"))
                .andExpect(status().isOk());

        adminDownload(admin, reportId, id).andExpect(status().isForbidden());
    }
}
