package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.oauth.OAuthCookies;
import dit.hua.gr.backend.oauth.OAuthProvider;
import dit.hua.gr.backend.oauth.OAuthProviders;
import dit.hua.gr.backend.filter.JwtAuthenticationFilter;
import dit.hua.gr.backend.service.AccountSecurityService;
import dit.hua.gr.backend.service.OAuthFlowService;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** The signed-in user's own ways of signing in. */
@RestController
@RequestMapping("/api/account")
public class AccountSecurityController {

    public record LinkStart(String authorizationUrl) {
    }

    private final AccountSecurityService security;
    private final OAuthProviders providers;
    private final OAuthCookies cookies;

    public AccountSecurityController(AccountSecurityService security, OAuthProviders providers,
                                     OAuthCookies cookies) {
        this.security = security;
        this.providers = providers;
        this.cookies = cookies;
    }

    @GetMapping("/security")
    public AccountSecurityService.Overview overview(
            @AuthenticationPrincipal User user,
            @RequestAttribute(JwtAuthenticationFilter.SESSION_ID) UUID sid) {
        return security.overview(user.getId(), sid);
    }

    /** Answers with the provider's address instead of redirecting: the page asks with its token, then navigates. */
    @PostMapping("/identities/{provider}")
    public LinkStart link(@PathVariable String provider, @AuthenticationPrincipal User user,
                          @RequestAttribute(JwtAuthenticationFilter.SESSION_ID) UUID sid,
                          HttpServletResponse response) {
        OAuthFlowService.Start start = security.beginLink(user.getId(), sid, providers.require(provider));
        cookies.set(response, OAuthCookies.FLOW, start.browserSecret(), OAuthFlowService.REQUEST_LIFETIME);
        return new LinkStart(start.authorizationUrl());
    }

    /** Works for a provider that is no longer configured too. */
    @DeleteMapping("/identities/{provider}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unlink(@PathVariable String provider, @AuthenticationPrincipal User user,
                       @RequestAttribute(JwtAuthenticationFilter.SESSION_ID) UUID sid) {
        OAuthProvider known = OAuthProvider.fromSlug(provider).orElseThrow(
                () -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Unknown provider"));
        security.unlink(user.getId(), sid, known);
    }
}
