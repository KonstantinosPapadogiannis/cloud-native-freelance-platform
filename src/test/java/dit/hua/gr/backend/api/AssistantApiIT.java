package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import dit.hua.gr.backend.config.AssistantKeyGuard;
import dit.hua.gr.backend.model.AssistantAction;
import dit.hua.gr.backend.model.AssistantActionStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.AssistantActionRepository;
import dit.hua.gr.backend.repository.AssistantConversationRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class AssistantApiIT extends ApiTestBase {

    private static final String KEY = "test-assistant-key";
    private static final String BASE = "/api/assistant";

    @Autowired
    AssistantActionRepository actions;

    @Autowired
    AssistantConversationRepository conversations;

    User owner, other, admin;

    @BeforeEach
    void setUp() {
        actions.deleteAll();
        owner = createUser("a-owner", Role.CLIENT, true);
        other = createUser("a-other", Role.FREELANCER, true);
        admin = createUser("a-admin", Role.ADMIN, true);
    }

    // ---- helpers

    private ResultActions call(User u, MockHttpServletRequestBuilder request, String key, String body)
            throws Exception {
        request.header("Authorization", bearer(tokenFor(u)));
        if (key != null) {
            request.header("X-Assistant-Key", key);
        }
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(request);
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private String conversation(User u, String title) throws Exception {
        return body(call(u, post(BASE + "/conversations"), KEY, "{\"title\":\"" + title + "\"}")
                        .andExpect(status().isOk()))
                .get("id")
                .asText();
    }

    private ResultActions message(User u, String cid, String kind, String content) throws Exception {
        return call(
                u,
                post(BASE + "/conversations/" + cid + "/messages"),
                KEY,
                "{\"kind\":\"" + kind + "\",\"content\":\"" + content + "\",\"tools\":[]}");
    }

    private String card(User u, String cid) throws Exception {
        return body(call(u, post(BASE + "/actions"), KEY, """
                {"conversationId":"%s","messageSeq":1,"tool":"post_project","title":"Post a project",
                 "params":{"title":"Site","budget":100},"display":[{"label":"Title","value":"Site"}],
                 "toolUseId":"tu_1"}""".formatted(cid)).andExpect(status().isOk()))
                .get("id")
                .asText();
    }

    private ResultActions claim(User u, String aid, boolean approve) throws Exception {
        return call(u, post(BASE + "/actions/" + aid + "/claim"), KEY, "{\"approve\":" + approve + "}");
    }

    private ResultActions result(User u, String aid, String outcome) throws Exception {
        return call(
                u,
                post(BASE + "/actions/" + aid + "/result"),
                KEY,
                "{\"status\":\"" + outcome + "\",\"summary\":\"done\",\"entities\":[{\"type\":\"project\",\"id\":7}]}");
    }

    private void expire(String aid) {
        AssistantAction a = actions.findById(UUID.fromString(aid)).orElseThrow();
        a.setExpiresAt(Instant.now().minusSeconds(1));
        actions.save(a);
    }

    private AssistantActionStatus statusOf(String aid) {
        return actions.findById(UUID.fromString(aid)).orElseThrow().getStatus();
    }

    private <T> List<T> inParallel(int n, Callable<T> task) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(n);
        try {
            List<Future<T>> futures = IntStream.range(0, n)
                    .mapToObj(i -> pool.submit(() -> {
                        start.await();
                        return task.call();
                    }))
                    .toList();
            start.countDown();
            List<T> out = new ArrayList<>();
            for (Future<T> f : futures) {
                out.add(f.get(20, TimeUnit.SECONDS));
            }
            return out;
        } finally {
            pool.shutdownNow();
        }
    }

    // ---- tests

    @Test
    void anonymousIs401() throws Exception {
        mvc.perform(get(BASE + "/conversations")).andExpect(status().isUnauthorized());
    }

    @Test
    void browserCannotWriteWithoutKey() throws Exception {
        String cid = conversation(owner, "Mine");
        String aid = card(owner, cid);
        message(owner, cid, "ASSISTANT", "hi").andExpect(status().isOk());

        List<MockHttpServletRequestBuilder> writes = List.of(
                post(BASE + "/conversations").content("{\"title\":\"x\"}"),
                post(BASE + "/conversations/" + cid + "/messages")
                        .content("{\"kind\":\"ASSISTANT\",\"content\":\"forged\"}"),
                put(BASE + "/conversations/" + cid + "/messages/1").content("{\"content\":\"forged\"}"),
                post(BASE + "/actions")
                        .content("{\"conversationId\":\"" + cid
                                + "\",\"tool\":\"t\",\"title\":\"t\",\"params\":{},\"display\":[]}"),
                post(BASE + "/actions/" + aid + "/claim").content("{\"approve\":true}"),
                post(BASE + "/actions/" + aid + "/result")
                        .content("{\"status\":\"CONFIRMED\",\"summary\":\"forged\"}"));
        for (MockHttpServletRequestBuilder write : writes) {
            mvc.perform(write.header("Authorization", bearer(tokenFor(owner))).contentType(MediaType.APPLICATION_JSON))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("ASSISTANT_KEY_REQUIRED"));
        }
        assertThat(statusOf(aid)).isEqualTo(AssistantActionStatus.PENDING);
        call(owner, get(BASE + "/conversations/" + cid), null, null)
                .andExpect(jsonPath("$.messages.length()").value(1))
                .andExpect(jsonPath("$.messages[0].content").value("hi"));
    }

    @Test
    void wrongKeyIs403() throws Exception {
        call(owner, post(BASE + "/conversations"), "nope", "{\"title\":\"x\"}").andExpect(status().isForbidden());
    }

    @Test
    void unsetKeyRefusesEveryRequest() {
        AssistantKeyGuard unset = new AssistantKeyGuard("");
        assertThat(unset.matches("")).isFalse();
        assertThat(unset.matches(null)).isFalse();
        assertThat(unset.matches(KEY)).isFalse();
    }

    @Test
    void conversationRoundTrip() throws Exception {
        String cid = conversation(owner, "x".repeat(80));
        message(owner, cid, "USER", "question")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.seq").value(1));
        message(owner, cid, "ASSISTANT", "").andExpect(jsonPath("$.seq").value(2));
        call(
                        owner,
                        put(BASE + "/conversations/" + cid + "/messages/2"),
                        KEY,
                        "{\"content\":\"answer\",\"tools\":[{\"name\":\"whoami\"}]}")
                .andExpect(status().isNoContent());
        call(owner, put(BASE + "/conversations/" + cid + "/messages/1"), KEY, "{\"content\":\"no\"}")
                .andExpect(status().isConflict());
        String aid = card(owner, cid);

        call(owner, get(BASE + "/conversations/" + cid), null, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("x".repeat(60)))
                .andExpect(jsonPath("$.messages[0].kind").value("USER"))
                .andExpect(jsonPath("$.messages[0].content").value("question"))
                .andExpect(jsonPath("$.messages[1].content").value("answer"))
                .andExpect(jsonPath("$.messages[1].tools[0].name").value("whoami"))
                .andExpect(jsonPath("$.actions[0].id").value(aid))
                .andExpect(jsonPath("$.actions[0].status").value("PENDING"))
                .andExpect(jsonPath("$.actions[0].params.budget").value(100))
                .andExpect(jsonPath("$.actions[0].display[0].label").value("Title"))
                .andExpect(jsonPath("$.actions[0].owner").doesNotExist());
    }

    @Test
    void otherUsersConversationIs404() throws Exception {
        String cid = conversation(owner, "Mine");
        call(other, get(BASE + "/conversations/" + cid), null, null).andExpect(status().isNotFound());
        call(other, delete(BASE + "/conversations/" + cid), null, null).andExpect(status().isNotFound());
        message(other, cid, "USER", "intruder").andExpect(status().isNotFound());
        assertThat(conversations.existsById(UUID.fromString(cid))).isTrue();
        call(other, get(BASE + "/conversations"), null, null)
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void otherUsersClaimIs403AndStaysPending() throws Exception {
        String aid = card(owner, conversation(owner, "Mine"));
        claim(other, aid, true).andExpect(status().isForbidden());
        assertThat(statusOf(aid)).isEqualTo(AssistantActionStatus.PENDING);
        claim(other, UUID.randomUUID().toString(), true).andExpect(status().isNotFound());
    }

    @Test
    void claimReturnsParams() throws Exception {
        String aid = card(owner, conversation(owner, "Mine"));
        claim(owner, aid, true)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("EXECUTING"))
                .andExpect(jsonPath("$.params.title").value("Site"));
    }

    @Test
    void parallelClaimOneExecuting() throws Exception {
        String aid = card(owner, conversation(owner, "Mine"));
        List<Integer> statuses = inParallel(
                2, () -> claim(owner, aid, true).andReturn().getResponse().getStatus());
        assertThat(statuses).containsExactlyInAnyOrder(200, 410);
        assertThat(statusOf(aid)).isEqualTo(AssistantActionStatus.EXECUTING);
    }

    @Test
    void expiredClaimIs410AndListedExpired() throws Exception {
        String cid = conversation(owner, "Mine");
        String unclaimed = card(owner, cid);
        String claimed = card(owner, cid);
        expire(unclaimed);
        expire(claimed);

        claim(owner, claimed, true).andExpect(status().isGone());

        assertThat(statusOf(claimed)).isEqualTo(AssistantActionStatus.EXPIRED);
        call(owner, get(BASE + "/conversations/" + cid), null, null)
                .andExpect(jsonPath("$.actions[0].status").value("EXPIRED"))
                .andExpect(jsonPath("$.actions[1].status").value("EXPIRED"));
    }

    @Test
    void cancelThenClaimIs410() throws Exception {
        String aid = card(owner, conversation(owner, "Mine"));
        claim(owner, aid, false)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));
        claim(owner, aid, true).andExpect(status().isGone());
        assertThat(statusOf(aid)).isEqualTo(AssistantActionStatus.CANCELLED);
    }

    @Test
    void resultOnlyFromExecuting() throws Exception {
        String cid = conversation(owner, "Mine");
        String aid = card(owner, cid);
        result(owner, aid, "CONFIRMED").andExpect(status().isConflict());
        claim(owner, aid, true).andExpect(status().isOk());
        result(other, aid, "CONFIRMED").andExpect(status().isNotFound());
        result(owner, aid, "CONFIRMED")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"))
                .andExpect(jsonPath("$.resultSummary").value("done"))
                .andExpect(jsonPath("$.resultEntities[0].id").value(7));
        result(owner, aid, "FAILED").andExpect(status().isConflict());
        assertThat(statusOf(aid)).isEqualTo(AssistantActionStatus.CONFIRMED);

        String failing = card(owner, cid);
        claim(owner, failing, true).andExpect(status().isOk());
        result(owner, failing, "FAILED").andExpect(jsonPath("$.status").value("FAILED"));
    }

    @Test
    void anInterruptedCallIsRecordedAsUnknown() throws Exception {
        String cid = conversation(owner, "Mine");
        String aid = card(owner, cid);
        claim(owner, aid, true).andExpect(status().isOk());
        result(owner, aid, "EXECUTING").andExpect(status().isBadRequest());
        result(owner, aid, "UNKNOWN")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UNKNOWN"));
        assertThat(statusOf(aid)).isEqualTo(AssistantActionStatus.UNKNOWN);
    }

    @Test
    void deleteKeepsActionsWithNullConversation() throws Exception {
        String cid = conversation(owner, "Mine");
        message(owner, cid, "USER", "q").andExpect(status().isOk());
        String aid = card(owner, cid);

        call(owner, delete(BASE + "/conversations/" + cid), null, null).andExpect(status().isNoContent());

        call(owner, get(BASE + "/conversations/" + cid), null, null).andExpect(status().isNotFound());
        call(owner, get(BASE + "/actions"), null, null)
                .andExpect(jsonPath("$[0].id").value(aid))
                .andExpect(jsonPath("$[0].conversationId").doesNotExist());
    }

    @Test
    void actionsListIsOwnNewestFirstAndFiltered() throws Exception {
        String cid = conversation(owner, "Mine");
        String first = card(owner, cid);
        Thread.sleep(5);
        Instant between = Instant.now();
        Thread.sleep(5);
        String second = card(owner, cid);
        card(other, conversation(other, "Theirs"));

        call(owner, get(BASE + "/actions"), null, null)
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].id").value(second))
                .andExpect(jsonPath("$[1].id").value(first));
        call(owner, get(BASE + "/actions?since=" + between), null, null)
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(second));
        call(owner, get(BASE + "/actions?limit=1"), null, null)
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void adminAllRequiresAdmin() throws Exception {
        card(owner, conversation(owner, "Mine"));
        call(owner, get(BASE + "/actions?all=true"), null, null).andExpect(status().isForbidden());
        call(admin, get(BASE + "/actions?all=true"), null, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].owner").value(owner.getUsername()));
        call(admin, get(BASE + "/actions"), null, null)
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void concurrentAppendsGetDistinctSeq() throws Exception {
        String cid = conversation(owner, "Mine");
        List<Integer> seqs = inParallel(
                6,
                () -> body(message(owner, cid, "USER", "m").andExpect(status().isOk()))
                        .get("seq")
                        .asInt());
        assertThat(seqs).containsExactlyInAnyOrder(1, 2, 3, 4, 5, 6);
    }

    @Test
    void listNewestFirst() throws Exception {
        String older = conversation(owner, "Older");
        Thread.sleep(5);
        String newer = conversation(owner, "Newer");
        call(owner, get(BASE + "/conversations"), null, null)
                .andExpect(jsonPath("$[0].id").value(newer))
                .andExpect(jsonPath("$[1].id").value(older));
        Thread.sleep(5);
        message(owner, older, "USER", "bump").andExpect(status().isOk());
        call(owner, get(BASE + "/conversations"), null, null)
                .andExpect(jsonPath("$[0].id").value(older))
                .andExpect(jsonPath("$[0].title").value("Older"))
                .andExpect(jsonPath("$[0].updatedAt").exists());
    }
}
