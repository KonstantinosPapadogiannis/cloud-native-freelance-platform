package dit.hua.gr.backend.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dit.hua.gr.backend.model.ExternalIdentity;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ExternalIdentityRepository;
import dit.hua.gr.backend.support.FakeOAuthProvider.Account;
import jakarta.servlet.http.Cookie;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.web.util.UriComponentsBuilder;

/** All three providers configured against one {@link FakeOAuthProvider}, and the steps a browser would take. */
public abstract class OAuthTestBase extends ApiTestBase {

    protected static final String APP = "http://localhost:3000";
    protected static final String TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";
    protected static final FakeOAuthProvider fake = new FakeOAuthProvider(Clock.systemUTC());
    private static final AtomicInteger ADDRESS = new AtomicInteger();

    @Autowired
    protected ExternalIdentityRepository identities;

    /** A trip in progress: where the browser was sent and the cookie it holds. */
    protected record Flow(String authorizationUrl, Cookie cookie) {
        public Flow {}

        public String param(String name) {
            String value = UriComponentsBuilder.fromUriString(authorizationUrl)
                    .build()
                    .getQueryParams()
                    .getFirst(name);
            return value == null ? null : URLDecoder.decode(value, StandardCharsets.UTF_8);
        }
    }

    @DynamicPropertySource
    static void providers(DynamicPropertyRegistry registry) {
        for (String slug : new String[] {"google", "github", "microsoft"}) {
            String prefix = "app.oauth." + slug + ".";
            registry.add(prefix + "client-id", () -> FakeOAuthProvider.CLIENT_ID);
            registry.add(prefix + "client-secret", () -> FakeOAuthProvider.CLIENT_SECRET);
            registry.add(prefix + "authorization-uri", () -> fake.baseUrl() + "/authorize");
            registry.add(prefix + "token-uri", () -> fake.baseUrl() + "/token");
            registry.add(prefix + "jwks-uri", () -> fake.baseUrl() + "/jwks");
            registry.add(prefix + "api-uri", () -> fake.baseUrl());
            registry.add(
                    prefix + "issuer", () -> fake.baseUrl() + (slug.equals("microsoft") ? "/{tenantid}/v2.0" : ""));
        }
    }

    @BeforeEach
    void followTheApplicationClock() {
        fake.useClock(clock);
        fake.keyIssuer(fake.baseUrl() + "/{tenantid}/v2.0");
    }

    @AfterEach
    void releaseTheClock() {
        clock.reset();
    }

    /** A different client address each time, so the per-address limit does not link unrelated tests. */
    protected static RequestPostProcessor from(String address) {
        return request -> {
            request.setRemoteAddr(address);
            return request;
        };
    }

    protected Flow start(String provider) throws Exception {
        int n = ADDRESS.incrementAndGet();
        MvcResult result = mvc.perform(
                        get("/api/oauth/" + provider + "/start").with(from("10.1." + (n / 250) + "." + (n % 250))))
                .andExpect(status().isFound())
                .andReturn();
        return new Flow(
                result.getResponse().getHeader(HttpHeaders.LOCATION),
                result.getResponse().getCookie("eh_oauth_flow"));
    }

    /** The provider sends the browser back with a code for this account. */
    protected MvcResult comeBack(String provider, Flow flow, Account account) throws Exception {
        String code = fake.authorize(flow.authorizationUrl(), account);
        return callback(provider, flow.cookie(), Map.of("state", flow.param("state"), "code", code));
    }

    protected MvcResult callback(String provider, Cookie cookie, Map<String, String> params) throws Exception {
        MockHttpServletRequestBuilder request = get("/api/oauth/" + provider + "/callback");
        params.forEach(request::param);
        if (cookie != null) {
            request.cookie(cookie);
        }
        return mvc.perform(request).andExpect(status().isFound()).andReturn();
    }

    protected static String location(MvcResult result) {
        return result.getResponse().getHeader(HttpHeaders.LOCATION);
    }

    protected static Cookie ticket(MvcResult result) {
        return result.getResponse().getCookie("eh_oauth_ticket");
    }

    protected Cookie ticketFor(String provider, Account account) throws Exception {
        return ticket(comeBack(provider, start(provider), account));
    }

    protected ResultActions exchange(Cookie ticket) throws Exception {
        MockHttpServletRequestBuilder request = post("/api/oauth/session");
        if (ticket != null) {
            request.cookie(ticket);
        }
        return mvc.perform(request);
    }

    protected static String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 12);
    }

    protected static Account google(String subject, String email, boolean verified) {
        return new Account(Map.of("sub", subject, "email", email, "email_verified", verified), null, null, false);
    }

    protected static Account github(long id, String email) {
        return new Account(
                null, Map.of("id", id), List.of(Map.of("email", email, "primary", true, "verified", true)), false);
    }

    protected static Account microsoft(String objectId, String email) {
        return new Account(
                Map.of("iss", fake.baseUrl() + "/" + TENANT + "/v2.0", "tid", TENANT, "oid", objectId, "email", email),
                null,
                null,
                false);
    }

    protected ExternalIdentity link(User user, SessionMethod provider, String subject) {
        return identities.save(new ExternalIdentity(user.getId(), provider, subject, user.getEmail(), clock.instant()));
    }
}
