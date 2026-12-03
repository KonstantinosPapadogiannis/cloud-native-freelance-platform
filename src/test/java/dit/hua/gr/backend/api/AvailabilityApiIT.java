package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.ChatMessage;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Review;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ReviewRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** The availability answer of every (action, state, caller) against what the real write endpoint then does. */
class AvailabilityApiIT extends ApiTestBase {

    private static final String AVAILABILITY = "/api/knowledge/availability";

    private static final Map<String, Role> ACTIONS = Map.ofEntries(
            Map.entry("client.project.edit", Role.CLIENT),
            Map.entry("client.project.delete", Role.CLIENT),
            Map.entry("client.project.complete", Role.CLIENT),
            Map.entry("client.application.accept", Role.CLIENT),
            Map.entry("client.review.post", Role.CLIENT),
            Map.entry("client.chat.send", Role.CLIENT),
            Map.entry("freelancer.project.complete", Role.FREELANCER),
            Map.entry("freelancer.application.submit", Role.FREELANCER),
            Map.entry("freelancer.review.post", Role.FREELANCER),
            Map.entry("freelancer.chat.send", Role.FREELANCER),
            Map.entry("admin.project.approve", Role.ADMIN),
            Map.entry("admin.project.deny", Role.ADMIN));

    /** Who calls: the project's side of the story, or someone with no part in it. */
    private enum Who {
        PARTY,
        APPLICANT,
        OUTSIDER
    }

    /** Extra history that changes some answers. */
    private enum History {
        NONE,
        REVIEWED_AND_MESSAGED
    }

    @Autowired
    private ApplicationRepository applications;

    @Autowired
    private ChatMessageRepository messages;

    @Autowired
    private ReviewRepository reviews;

    private record Fixture(Project project, User client, User assigned, Application application) {}

    static Stream<Arguments> cases() {
        List<Arguments> cases = new ArrayList<>();
        ACTIONS.keySet().stream().sorted().forEach(action -> {
            for (ProjectStatus state : ProjectStatus.values()) {
                for (Who who : Who.values()) {
                    for (History history : History.values()) {
                        cases.add(Arguments.of(action, state, who, history));
                    }
                }
            }
        });
        return cases.stream();
    }

    private Fixture fixture(ProjectStatus state, History history) {
        User client = createUser("av-client", Role.CLIENT, true);
        User applicant = createUser("av-applicant", Role.FREELANCER, true);
        Project project = createProject(client, state);
        boolean started = state == ProjectStatus.IN_PROGRESS || state == ProjectStatus.COMPLETED;
        // Assigned before the application is saved: saving the project again would drop it from its collection.
        User assigned = null;
        if (started) {
            assigned = createUser("av-assigned", Role.FREELANCER, true);
            project.setFreelancer(assigned);
            project = projects.save(project);
        }
        Application application = new Application();
        application.setProject(project);
        application.setFreelancer(applicant);
        application.setApplicationStatus(ApplicationStatus.WAITING);
        application.setCreated_at(LocalDateTime.now());
        application = applications.save(application);
        if (history == History.REVIEWED_AND_MESSAGED) {
            ChatMessage message = new ChatMessage();
            message.setProject(project);
            message.setFreelancer(started ? assigned : applicant);
            message.setSender(client);
            message.setContent("γεια");
            messages.save(message);
            if (state == ProjectStatus.COMPLETED) {
                review(project, client, assigned);
                review(project, assigned, client);
            }
        }
        return new Fixture(project, client, assigned, application);
    }

    private void review(Project project, User author, User target) {
        Review review = new Review();
        review.setProject(project);
        review.setAuthor(author);
        review.setTarget(target);
        review.setRating(5);
        reviews.save(review);
    }

    private User caller(Role role, Who who, Fixture f) {
        if (role == Role.ADMIN) {
            return createUser("av-admin", Role.ADMIN, true);
        }
        if (who == Who.OUTSIDER) {
            return createUser("av-outsider", role, true);
        }
        if (role == Role.CLIENT) {
            return f.client();
        }
        return who == Who.PARTY && f.assigned() != null
                ? f.assigned()
                : f.application().getFreelancer();
    }

    private MockHttpServletRequestBuilder write(String action, Fixture f, String freelancer) throws Exception {
        int id = f.project().getId();
        String verb = action.substring(action.indexOf('.') + 1);
        return switch (verb) {
            case "project.edit" ->
                jsonBody(
                        put("/api/project/{id}", id),
                        Map.of(
                                "title",
                                "Νέος τίτλος",
                                "description",
                                "Περιγραφή",
                                "budget",
                                200,
                                "deadline",
                                LocalDate.now().plusDays(40).toString()));
            case "project.delete" -> delete("/api/project/{id}", id);
            case "project.complete" -> put("/api/project/{id}/complete", id);
            case "project.approve" -> jsonBody(put("/api/project/{id}/approve", id), Map.of("reason", "ok"));
            case "project.deny" -> jsonBody(put("/api/project/{id}/deny", id), Map.of("reason", "όχι"));
            case "application.accept" ->
                put("/api/application/{id}/approve", f.application().getId());
            case "application.submit" ->
                jsonBody(post("/api/projects/{id}/applications", id), Map.of("coverLetter", "γεια"));
            case "review.post" -> jsonBody(post("/api/projects/{id}/reviews", id), Map.of("rating", 5));
            case "chat.send" -> {
                var request = jsonBody(post("/api/chat/{id}/send", id), Map.of("content", "γεια"));
                yield freelancer == null ? request : request.param("freelancer", freelancer);
            }
            default -> throw new IllegalArgumentException(action);
        };
    }

    private MockHttpServletRequestBuilder jsonBody(MockHttpServletRequestBuilder request, Object body)
            throws Exception {
        return request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
    }

    private MockHttpServletResponse ask(User user, String action, Object target, String freelancer) throws Exception {
        var request = get(AVAILABILITY)
                .param("action", action)
                .param("target", String.valueOf(target))
                .header("Authorization", bearer(tokenFor(user)));
        if (freelancer != null) {
            request.param("freelancer", freelancer);
        }
        return mvc.perform(request).andReturn().getResponse();
    }

    private JsonNode body(MockHttpServletResponse response) throws Exception {
        return json.readTree(response.getContentAsString(java.nio.charset.StandardCharsets.UTF_8));
    }

    @ParameterizedTest(name = "{0} on {1} by {2}, {3}")
    @MethodSource("cases")
    void everyActionAnswersLikeItsWriteEndpoint(String action, ProjectStatus state, Who who, History history)
            throws Exception {
        Fixture f = fixture(state, history);
        Role role = ACTIONS.get(action);
        User caller = caller(role, who, f);
        // A client names the freelancer of the conversation or of the application; a freelancer means themselves.
        String freelancer = role == Role.CLIENT && (action.endsWith("chat.send") || action.endsWith("accept"))
                ? f.application().getFreelancer().getUsername()
                : null;

        MockHttpServletResponse answer = ask(caller, action, f.project().getId(), freelancer);
        MockHttpServletResponse written = mvc.perform(
                        write(action, f, freelancer).header("Authorization", bearer(tokenFor(caller))))
                .andReturn()
                .getResponse();
        boolean succeeded = written.getStatus() / 100 == 2;

        // Only a project that is none of the caller's business is hidden, and then the write is refused too.
        if (who == Who.OUTSIDER && role != Role.ADMIN && state != ProjectStatus.APPROVED) {
            assertThat(answer.getStatus()).isEqualTo(404);
            assertThat(succeeded).isFalse();
            return;
        }
        assertThat(answer.getStatus()).isEqualTo(200);
        assertThat(body(answer).get("allowed").asBoolean())
                .as("write answered %s %s", written.getStatus(), written.getContentAsString())
                .isEqualTo(succeeded);
        if (succeeded) {
            assertThat(body(answer).get("reasonCodes")).isEmpty();
        } else {
            assertThat(body(answer).get("reasonCodes").get(0).asText())
                    .as("write answered %s %s", written.getStatus(), written.getContentAsString())
                    .isEqualTo(body(written).get("code").asText());
            assertThat(body(answer).get("nextStep").asText()).isNotBlank();
            assertThat(body(answer).get("clauseIds")).isNotEmpty();
        }
    }

    @Test
    void acceptWithoutAFreelancerNamesNoWaitingApplication() throws Exception {
        User client = createUser("av-empty", Role.CLIENT, true);
        Project project = createProject(client, ProjectStatus.APPROVED);

        JsonNode answer = body(ask(client, "client.application.accept", project.getId(), null));

        assertThat(answer.get("reasonCodes").get(0).asText()).isEqualTo("APPLICATION_WRONG_STATE");
    }

    @Test
    void unknownActionIs400() throws Exception {
        User client = createUser("av-unknown", Role.CLIENT, true);

        MockHttpServletResponse response = ask(client, "client.project.paint", 1, null);

        assertThat(response.getStatus()).isEqualTo(400);
        assertThat(body(response).get("code").asText()).isEqualTo("VALIDATION_FAILED");
    }

    @Test
    void adminOnlyActionForFreelancerIs403WithoutClauseText() throws Exception {
        User freelancer = createUser("av-nosy", Role.FREELANCER, true);

        MockHttpServletResponse response = ask(freelancer, "admin.project.approve", 1, null);

        assertThat(response.getStatus()).isEqualTo(403);
        assertThat(response.getContentAsString()).doesNotContain("ADM-").doesNotContain("clauseIds");
    }

    @Test
    void unknownTargetIs404UniformWithForbidden() throws Exception {
        User owner = createUser("av-owner", Role.CLIENT, true);
        User other = createUser("av-other", Role.CLIENT, true);
        Project hidden = createProject(owner, ProjectStatus.PENDING);

        JsonNode missing = body(ask(other, "client.project.edit", 999_999, null));
        JsonNode forbidden = body(ask(other, "client.project.edit", hidden.getId(), null));

        assertThat(missing.get("status").asInt()).isEqualTo(404);
        assertThat(forbidden.get("status")).isEqualTo(missing.get("status"));
        assertThat(forbidden.get("code")).isEqualTo(missing.get("code"));
        assertThat(forbidden.get("detail")).isEqualTo(missing.get("detail"));
    }

    @Test
    void anonymousIs401() throws Exception {
        var response = mvc.perform(
                        get(AVAILABILITY).param("action", "client.project.edit").param("target", "1"))
                .andReturn()
                .getResponse();

        assertThat(response.getStatus()).isEqualTo(401);
    }
}
