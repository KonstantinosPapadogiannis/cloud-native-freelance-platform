package dit.hua.gr.backend.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class CvCompleteReportIT extends ApiTestBase {

    @Autowired
    ApplicationRepository applications;

    @Autowired
    JdbcTemplate jdbc;

    User admin, client, otherClient, freelancer, otherFreelancer, unrelatedFreelancer;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        otherClient = createUser("client2", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
        otherFreelancer = createUser("freelancer2", Role.FREELANCER, true);
        unrelatedFreelancer = createUser("freelancer3", Role.FREELANCER, true);
    }

    private ResultActions send(User u, MockHttpServletRequestBuilder b, String body) throws Exception {
        b = b.header("Authorization", bearer(tokenFor(u)));
        if (body != null) {
            b = b.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(b);
    }

    private Application applicationWithCv(Project p, User f) {
        Application a = new Application();
        a.setProject(p);
        a.setFreelancer(f);
        a.setCover_letter("Hello");
        a.setCreated_at(java.time.LocalDateTime.now());
        a.setApplicationStatus(ApplicationStatus.WAITING);
        a.setCvFilePath(f.getUsername() + "/" + p.getId() + "/cv.pdf");
        return applications.save(a);
    }

    private Project assignedProject(ProjectStatus status) {
        Project p = createProject(client, status);
        p.setFreelancer(freelancer);
        return projects.save(p);
    }

    // ---- CV download ----

    @Test
    void downloadCvWithoutTokenReturns401() throws Exception {
        Application a = applicationWithCv(createProject(client, ProjectStatus.APPROVED), freelancer);
        mvc.perform(get("/api/application/" + a.getId() + "/download-cv")).andExpect(status().isUnauthorized());
    }

    @Test
    void downloadCvByOtherFreelancerReturns403() throws Exception {
        Application a = applicationWithCv(createProject(client, ProjectStatus.APPROVED), freelancer);
        send(otherFreelancer, get("/api/application/" + a.getId() + "/download-cv"), null)
                .andExpect(status().isForbidden());
    }

    @Test
    void downloadCvByOtherClientReturns403() throws Exception {
        Application a = applicationWithCv(createProject(client, ProjectStatus.APPROVED), freelancer);
        send(otherClient, get("/api/application/" + a.getId() + "/download-cv"), null)
                .andExpect(status().isForbidden());
    }

    @Test
    void downloadCvByAdminReturns403() throws Exception {
        Application a = applicationWithCv(createProject(client, ProjectStatus.APPROVED), freelancer);
        send(admin, get("/api/application/" + a.getId() + "/download-cv"), null).andExpect(status().isForbidden());
    }

    @Test
    void downloadCvByApplicantAndProjectClientReturns200() throws Exception {
        Application a = applicationWithCv(createProject(client, ProjectStatus.APPROVED), freelancer);
        for (User u : new User[] {freelancer, client}) {
            send(u, get("/api/application/" + a.getId() + "/download-cv"), null)
                    .andExpect(status().isOk())
                    .andExpect(content().contentType(MediaType.APPLICATION_PDF));
        }
    }

    @Test
    void downloadCvResponseHasNoWildcardCors() throws Exception {
        Application a = applicationWithCv(createProject(client, ProjectStatus.APPROVED), freelancer);
        send(
                        client,
                        get("/api/application/" + a.getId() + "/download-cv").header("Origin", "http://localhost:3000"),
                        null)
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:3000"));
        send(client, get("/api/application/" + a.getId() + "/download-cv"), null)
                .andExpect(header().doesNotExist("Access-Control-Allow-Origin"));
    }

    // ---- apply with CV ----

    private ResultActions applyWithCv(Project p, String filename, int bytes) throws Exception {
        byte[] content = new byte[bytes];
        byte[] header = "%PDF-1.4".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        System.arraycopy(header, 0, content, 0, Math.min(header.length, content.length));
        MockMultipartFile cv = new MockMultipartFile("cv", filename, "application/octet-stream", content);
        return mvc.perform(multipart("/api/projects/" + p.getId() + "/applications")
                .file(cv)
                .param("coverLetter", "Hello")
                .header("Authorization", bearer(tokenFor(freelancer))));
    }

    @Test
    void applyRejectsCvWithoutAllowedExtension() throws Exception {
        long before = applications.count();
        Project p = createProject(client, ProjectStatus.APPROVED);
        for (String name : new String[] {"resume", "resume.exe", "resume.pdf.exe", ""}) {
            applyWithCv(p, name, 10)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
        assertEquals(before, applications.count());
        applyWithCv(p, "resume.PDF", 10).andExpect(status().isCreated());
        assertEquals(before + 1, applications.count());
    }

    @Test
    void applyRejectsCvWhoseContentIsNotItsFileType() throws Exception {
        long before = applications.count();
        Project p = createProject(client, ProjectStatus.APPROVED);
        byte[] page = "<html><script>alert(1)</script></html>".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        for (String name : new String[] {"resume.pdf", "resume.docx", "resume.png", "resume.jpg"}) {
            mvc.perform(multipart("/api/projects/" + p.getId() + "/applications")
                            .file(new MockMultipartFile("cv", name, "application/pdf", page))
                            .header("Authorization", bearer(tokenFor(freelancer))))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        }
        assertEquals(before, applications.count());
    }

    @Test
    void applyRejectsCvAboveFiveMegabytes() throws Exception {
        long before = applications.count();
        Project p = createProject(client, ProjectStatus.APPROVED);
        applyWithCv(p, "resume.pdf", 7 * 1024 * 1024)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        assertEquals(before, applications.count());
    }

    // ---- complete ----

    @Test
    void completeFromApprovedReturns409() throws Exception {
        Project p = assignedProject(ProjectStatus.APPROVED);
        send(admin, put("/api/project/" + p.getId() + "/complete"), null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PROJECT_WRONG_STATE"));
    }

    @Test
    void completeByUnrelatedFreelancerReturns403() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        send(unrelatedFreelancer, put("/api/project/" + p.getId() + "/complete"), null)
                .andExpect(status().isForbidden());
        send(otherClient, put("/api/project/" + p.getId() + "/complete"), null).andExpect(status().isForbidden());
    }

    @Test
    void completeByAssignedFreelancerClientAndAdminReturns200() throws Exception {
        for (User u : new User[] {freelancer, client}) {
            Project p = assignedProject(ProjectStatus.IN_PROGRESS);
            send(u, put("/api/project/" + p.getId() + "/complete"), null)
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.projectStatus").value("COMPLETED"));
        }
    }

    // ---- reports ----

    private String report(Project p, String reason) {
        return "{\"projectId\":" + p.getId() + ",\"reason\":\"" + reason + "\"}";
    }

    @Test
    void reportByUnrelatedUserReturns403() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        send(unrelatedFreelancer, post("/api/report"), report(p, "Spam")).andExpect(status().isForbidden());
        send(otherClient, post("/api/report"), report(p, "Spam")).andExpect(status().isForbidden());
    }

    @Test
    void reportByClientOfProjectOk() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        send(client, post("/api/report"), report(p, "Not delivered"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.projectId").value(p.getId()))
                .andExpect(jsonPath("$.reporterUsername").doesNotExist()) // the reporter view, not the admin one
                .andExpect(jsonPath("$.reason").value("Not delivered"))
                .andExpect(jsonPath("$.status").value("PENDING"));
        send(freelancer, post("/api/report"), report(p, "Not paid")).andExpect(status().isCreated());
    }

    @Test
    void reportByApplicantOk() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        applicationWithCv(p, otherFreelancer);
        send(otherFreelancer, post("/api/report"), report(p, "Misleading")).andExpect(status().isCreated());
    }

    @Test
    void reportResponseHasNoUserEntities() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        send(client, post("/api/report"), report(p, "Not delivered"))
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(jsonPath("$.reporter").doesNotExist())
                .andExpect(jsonPath("$.project").doesNotExist())
                .andExpect(
                        content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("password"))));
    }

    @Test
    void reportUpdateResponseHasNoUserEntities() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        String created = send(client, post("/api/report"), report(p, "Not delivered"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        int reportId = json.readTree(created).get("id").asInt();
        send(admin, put("/api/report/" + reportId), "{\"status\":\"IN_REVIEW\",\"adminResponse\":\"Looking\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(reportId))
                .andExpect(jsonPath("$.status").value("IN_REVIEW"))
                .andExpect(jsonPath("$.adminResponse").value("Looking"))
                .andExpect(jsonPath("$.reporter").doesNotExist())
                .andExpect(jsonPath("$.project").doesNotExist())
                .andExpect(
                        content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("password"))));
    }

    @Test
    void reportUpdateKeepsAdminResponsesUpTo2000Characters() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        String created = send(client, post("/api/report"), report(p, "Not delivered"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        int reportId = json.readTree(created).get("id").asInt();
        String longest = "α".repeat(2000);
        send(
                        admin,
                        put("/api/report/" + reportId),
                        "{\"status\":\"RESOLVED\",\"reporterReply\":\"Done\",\"adminResponse\":\"" + longest + "\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.adminResponse").value(longest));
        send(admin, put("/api/report/" + reportId), "{\"status\":\"RESOLVED\",\"adminResponse\":\"" + longest + "x\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        // without a status the stored one stays
        send(admin, put("/api/report/" + reportId), "{\"adminResponse\":\"x\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RESOLVED"));
        send(admin, put("/api/report/" + reportId), "{\"status\":\"BOGUS\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        send(admin, put("/api/report/999999"), "{\"status\":\"RESOLVED\"}")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void reportWithBlankReasonReturns400() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        send(client, post("/api/report"), report(p, "  ")).andExpect(status().isBadRequest());
        send(client, post("/api/report"), "{\"reason\":\"x\"}").andExpect(status().isBadRequest());
    }

    @Test
    void reportOnUnknownProjectReturns404() throws Exception {
        send(client, post("/api/report"), "{\"projectId\":999999,\"reason\":\"x\"}")
                .andExpect(status().isNotFound());
    }

    @Test
    void reportStillAcceptsLegacyDescriptionField() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        send(client, post("/api/report"), "{\"projectId\":" + p.getId() + ",\"description\":\"legacy\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.reason").value("legacy"));
    }

    @Test
    void reportedUserMustBeAnotherParticipant() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        String body = "{\"projectId\":" + p.getId() + ",\"reason\":\"x\",\"reportedUserId\":%d}";
        send(client, post("/api/report"), body.formatted(freelancer.getId())).andExpect(status().isCreated());
        send(client, post("/api/report"), body.formatted(client.getId())).andExpect(status().isBadRequest());
        send(client, post("/api/report"), body.formatted(unrelatedFreelancer.getId()))
                .andExpect(status().isBadRequest());
        send(client, post("/api/report"), body.formatted(999999)).andExpect(status().isBadRequest());
    }

    /** Freelancers only deal with the client, so any other name is answered alike, applicant or not. */
    @Test
    void aFreelancerCanNameOnlyTheClient() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        applicationWithCv(p, otherFreelancer);
        String body = "{\"projectId\":" + p.getId() + ",\"reason\":\"x\",\"reportedUserId\":%d}";
        for (User named : new User[] {otherFreelancer, unrelatedFreelancer}) {
            send(freelancer, post("/api/report"), body.formatted(named.getId())).andExpect(status().isBadRequest());
        }
        for (User named : new User[] {freelancer, unrelatedFreelancer}) {
            send(otherFreelancer, post("/api/report"), body.formatted(named.getId()))
                    .andExpect(status().isBadRequest());
        }
    }

    // ---- which conversation a report concerns ----

    /** Files a report and returns the freelancer whose conversation it recorded, or null. */
    private Integer reportedConversation(User reporter, Project p, User reportedUser) throws Exception {
        String body = reportedUser == null
                ? report(p, "x")
                : "{\"projectId\":" + p.getId() + ",\"reason\":\"x\",\"reportedUserId\":" + reportedUser.getId() + "}";
        String response = send(reporter, post("/api/report"), body)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return conversationOf(json.readTree(response).get("id").asInt());
    }

    private Integer conversationOf(int reportId) {
        return jdbc.queryForObject("SELECT chat_freelancer_id FROM reports WHERE id = ?", Integer.class, reportId);
    }

    @Test
    void reportByAssigneeConcernsTheirOwnConversation() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        applicationWithCv(p, otherFreelancer);
        assertEquals(freelancer.getId(), reportedConversation(freelancer, p, null));
        assertEquals(freelancer.getId(), reportedConversation(freelancer, p, client));
    }

    @Test
    void reportByApplicantNeverConcernsAnotherFreelancersConversation() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        applicationWithCv(p, otherFreelancer);
        assertEquals(otherFreelancer.getId(), reportedConversation(otherFreelancer, p, client));
        assertEquals(otherFreelancer.getId(), reportedConversation(otherFreelancer, p, null));
    }

    @Test
    void reportByClientOnAFreelancerConcernsThatConversation() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        applicationWithCv(p, otherFreelancer);
        assertEquals(otherFreelancer.getId(), reportedConversation(client, p, otherFreelancer));
    }

    @Test
    void reportByClientWithoutReportedUserConcernsTheAssignee() throws Exception {
        Project p = assignedProject(ProjectStatus.IN_PROGRESS);
        assertEquals(freelancer.getId(), reportedConversation(client, p, null));
    }

    @Test
    void reportByClientWithNobodyAssignedConcernsNoConversation() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        assertNull(reportedConversation(client, p, null));
    }

    @Test
    void assignmentAfterFilingLeavesTheReportWithoutAConversation() throws Exception {
        Project p = createProject(client, ProjectStatus.APPROVED);
        String response = send(client, post("/api/report"), report(p, "x"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        int reportId = json.readTree(response).get("id").asInt();
        p.setFreelancer(freelancer);
        projects.save(p);
        send(admin, put("/api/report/" + reportId), "{\"status\":\"IN_REVIEW\"}")
                .andExpect(status().isOk());
        assertNull(conversationOf(reportId));
    }
}
