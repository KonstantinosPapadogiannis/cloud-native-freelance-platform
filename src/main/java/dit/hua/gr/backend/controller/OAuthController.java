package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.config.MailSettings;
import dit.hua.gr.backend.dto.OAuthRegisterRequest;
import dit.hua.gr.backend.dto.RegisterResponse;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.OAuthRequest;
import dit.hua.gr.backend.oauth.OAuthClient;
import dit.hua.gr.backend.oauth.OAuthCookies;
import dit.hua.gr.backend.oauth.OAuthProvider;
import dit.hua.gr.backend.oauth.OAuthProviderException;
import dit.hua.gr.backend.oauth.OAuthProviders;
import dit.hua.gr.backend.oauth.ProviderIdentity;
import dit.hua.gr.backend.service.AccountSecurityService;
import dit.hua.gr.backend.service.OAuthFlowService;
import dit.hua.gr.backend.service.OAuthSignInService;
import dit.hua.gr.backend.service.RegistrationThrottle;
import dit.hua.gr.backend.service.RequestRateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.Arrays;
import java.util.List;

/**
 * Sign-in with an external provider. The browser is only ever redirected to pages of this application or to the
 * configured provider, and nothing secret travels in a URL.
 */
@RestController
public class OAuthController {

    private static final Logger log = LoggerFactory.getLogger(OAuthController.class);

    public record ProviderView(String id, String name) {
    }

    private final OAuthProviders providers;
    private final OAuthFlowService flows;
    private final OAuthSignInService signIn;
    private final AccountSecurityService accounts;
    private final OAuthClient client;
    private final OAuthCookies cookies;
    private final MailSettings settings;
    private final RequestRateLimiter startLimiter;
    private final RegistrationThrottle registrations;

    public OAuthController(OAuthProviders providers, OAuthFlowService flows, OAuthSignInService signIn,
                           AccountSecurityService accounts, OAuthClient client, OAuthCookies cookies,
                           MailSettings settings,
                           @Qualifier("oauthStartLimiter") RequestRateLimiter startLimiter,
                           RegistrationThrottle registrations) {
        this.registrations = registrations;
        this.providers = providers;
        this.flows = flows;
        this.signIn = signIn;
        this.accounts = accounts;
        this.client = client;
        this.cookies = cookies;
        this.settings = settings;
        this.startLimiter = startLimiter;
    }

    @GetMapping("/api/public/auth/providers")
    public List<ProviderView> providers() {
        return providers.configured().stream()
                .map(c -> new ProviderView(c.provider().slug(), c.provider().displayName()))
                .toList();
    }

    /** Opened by a plain link, so a refusal is explained on the sign-in page; only an unknown name is a 404. */
    @GetMapping("/api/oauth/{provider}/start")
    public ResponseEntity<Void> start(@PathVariable String provider, HttpServletRequest request,
                                      HttpServletResponse response) {
        OAuthProvider named = Arrays.stream(OAuthProvider.values())
                .filter(p -> p.slug().equals(provider)).findFirst().orElse(null);
        if (named != null && providers.configured().stream().noneMatch(c -> c.provider() == named)) {
            return failure(named, ErrorCode.OAUTH_PROVIDER_ERROR, false);
        }
        OAuthProviders.Config config = providers.require(provider);
        if (!startLimiter.tryAcquire(request.getRemoteAddr())) {
            return failure(config.provider(), ErrorCode.TOO_MANY_REQUESTS, false);
        }
        OAuthFlowService.Start start = flows.begin(config, null);
        cookies.set(response, OAuthCookies.FLOW, start.browserSecret(), OAuthFlowService.REQUEST_LIFETIME);
        return redirect(start.authorizationUrl());
    }

    /** Where the provider sends the browser back. Every outcome is a redirect to the frontend. */
    @GetMapping("/api/oauth/{provider}/callback")
    public ResponseEntity<Void> callback(@PathVariable String provider,
                                         @RequestParam(required = false) String state,
                                         @RequestParam(required = false) String code,
                                         @RequestParam(required = false) String error,
                                         @CookieValue(name = OAuthCookies.FLOW, required = false) String browser,
                                         HttpServletResponse response) {
        OAuthProviders.Config config = providers.require(provider);
        OAuthFlowService.Consumed consumed = flows.consume(config.provider(), state, browser).orElse(null);
        if (consumed == null) {
            return failure(config.provider(), ErrorCode.OAUTH_FLOW_EXPIRED, false);
        }
        cookies.clear(response, OAuthCookies.FLOW);
        boolean linking = consumed.request().isLinking();
        if (consumed.expired()) {
            return failure(config.provider(), ErrorCode.OAUTH_FLOW_EXPIRED, linking);
        }
        if (error != null || code == null) {
            return failure(config.provider(), "access_denied".equals(error)
                    ? ErrorCode.OAUTH_CANCELLED : ErrorCode.OAUTH_PROVIDER_ERROR, linking);
        }
        try {
            if (linking) {
                accounts.completeLink(consumed.request(), identify(config, code, consumed.request()));
                return redirect(settings.link("/account/security?linked=" + config.provider().slug()));
            }
            OAuthSignInService.Ticket ticket = signIn.complete(identify(config, code, consumed.request()));
            cookies.set(response, OAuthCookies.TICKET, ticket.code(), OAuthSignInService.TICKET_LIFETIME);
            return redirect(settings.link("/oauth/complete"));
        } catch (OAuthProviderException e) {
            // The message is built by this application and never carries codes or tokens.
            log.warn("Sign-in with {} failed: {}", config.provider(), e.getMessage());
            return failure(config.provider(), ErrorCode.OAUTH_PROVIDER_ERROR, linking);
        } catch (ApiException e) {
            return failure(config.provider(), e.getCode(), linking);
        }
    }

    @PostMapping("/api/oauth/session")
    public ResponseEntity<OAuthSignInService.SessionResult> session(
            @CookieValue(name = OAuthCookies.TICKET, required = false) String ticket, HttpServletResponse response) {
        OAuthSignInService.Exchange exchange = signIn.exchange(ticket);
        if (exchange.formTicket() != null) {
            cookies.set(response, OAuthCookies.TICKET, exchange.formTicket(), OAuthSignInService.SIGN_UP_LIFETIME);
        } else if (exchange.body() instanceof OAuthSignInService.SignedIn) {
            cookies.clear(response, OAuthCookies.TICKET);
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(exchange.body());
    }

    /** Drops an unfinished sign-up, so that the next person at this browser does not find it. */
    @DeleteMapping("/api/oauth/session")
    public ResponseEntity<Void> forget(HttpServletResponse response) {
        cookies.clear(response, OAuthCookies.TICKET);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/oauth/register")
    public ResponseEntity<RegisterResponse> register(
            @CookieValue(name = OAuthCookies.TICKET, required = false) String ticket,
            @Valid @RequestBody OAuthRegisterRequest request, HttpServletRequest http, HttpServletResponse response) {
        registrations.check(http.getRemoteAddr());
        RegisterResponse registered = signIn.register(ticket, request);
        cookies.clear(response, OAuthCookies.TICKET);
        return ResponseEntity.status(HttpStatus.CREATED).body(registered);
    }

    /** Talks to the provider outside any database transaction. */
    private ProviderIdentity identify(OAuthProviders.Config config, String code, OAuthRequest request) {
        return client.identify(config, code, request.getCodeVerifier(), flows.redirectUri(config.provider()),
                request.getNonce());
    }

    /** A refused sign-in goes back to the sign-in page, a refused addition to the page it started from. */
    private ResponseEntity<Void> failure(OAuthProvider provider, ErrorCode code, boolean linking) {
        String page = linking ? "/account/security" : "/login";
        return redirect(settings.link(page + "?oauth_error=" + code + "&provider=" + provider.slug()));
    }

    private static ResponseEntity<Void> redirect(String url) {
        return ResponseEntity.status(HttpStatus.FOUND)
                .cacheControl(CacheControl.noStore())
                .header("Referrer-Policy", "no-referrer")
                .location(URI.create(url))
                .build();
    }
}
