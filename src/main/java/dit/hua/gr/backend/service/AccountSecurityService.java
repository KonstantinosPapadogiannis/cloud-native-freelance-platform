package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.ExternalIdentity;
import dit.hua.gr.backend.model.OAuthRequest;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.oauth.OAuthProvider;
import dit.hua.gr.backend.oauth.OAuthProviders;
import dit.hua.gr.backend.oauth.ProviderIdentity;
import dit.hua.gr.backend.repository.ExternalIdentityRepository;
import dit.hua.gr.backend.repository.PasskeyRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * How a signed-in user changes the ways into their account. Adding or removing one needs a recent sign-in,
 * administrators take no provider, and nobody is left without a way to sign in.
 */
@Service
public class AccountSecurityService {

    public record IdentityView(String provider, String email, Instant createdAt, Instant lastUsedAt) {}

    public record Overview(
            String email,
            boolean hasPassword,
            boolean canLinkProviders,
            boolean recentSignIn,
            List<IdentityView> identities,
            List<PasskeyService.PasskeyView> passkeys) {}

    private final UserRepository users;
    private final ExternalIdentityRepository identities;
    private final PasskeyRepository passkeys;
    private final AuthSessionService sessions;
    private final OAuthFlowService flows;
    private final SecurityNotifier notifier;
    private final Clock clock;
    private final Duration reauthWindow;

    public AccountSecurityService(
            UserRepository users,
            ExternalIdentityRepository identities,
            PasskeyRepository passkeys,
            AuthSessionService sessions,
            OAuthFlowService flows,
            SecurityNotifier notifier,
            Clock clock,
            @Value("${app.security.reauth-window:PT10M}") Duration reauthWindow) {
        this.users = users;
        this.identities = identities;
        this.passkeys = passkeys;
        this.sessions = sessions;
        this.flows = flows;
        this.notifier = notifier;
        this.clock = clock;
        this.reauthWindow = reauthWindow;
    }

    @Transactional(readOnly = true)
    public Overview overview(int userId, UUID sid) {
        User user = users.findById(userId).orElseThrow();
        List<IdentityView> linked = identities.findByUserIdOrderByCreatedAt(userId).stream()
                .map(i -> new IdentityView(
                        OAuthProvider.of(i.getProvider()).slug(), i.getEmail(), i.getCreatedAt(), i.getLastUsedAt()))
                .toList();
        return new Overview(
                user.getEmail(),
                user.getPassword() != null,
                user.getRole() != Role.ADMIN,
                sessions.signedInWithin(sid, reauthWindow),
                linked,
                passkeys.findByUserIdOrderByCreatedAt(userId).stream()
                        .map(PasskeyService.PasskeyView::of)
                        .toList());
    }

    /** Starts the trip to the provider that will add it to this account. */
    @Transactional
    public OAuthFlowService.Start beginLink(int userId, UUID sid, OAuthProviders.Config config) {
        User user = users.findById(userId).orElseThrow();
        requireMayChange(user, sid);
        return flows.begin(config, new OAuthFlowService.LinkContext(userId, sid, user.getTokenVersion()));
    }

    /**
     * Adds the identity the provider returned. The browser arrives without a token, so everything that was true
     * when the trip started is checked again. The account's email is never changed here.
     */
    @Transactional
    public void completeLink(OAuthRequest request, ProviderIdentity identity) {
        Instant now = clock.instant();
        // Locked, so that a password reset or another change of sign-in methods cannot run in between.
        User user = users.lockById(request.getUserId()).orElseThrow(AccountSecurityService::flowExpired);
        if (!request.getExpiresAt().isAfter(now)
                || user.getTokenVersion() != request.getTokenVersion()
                || sessions.state(request.getSessionId(), user.getId()) != AuthSessionService.SessionState.ACTIVE) {
            throw flowExpired();
        }
        if (user.getRole() == Role.ADMIN || !user.isVerified()) {
            throw notAllowed();
        }
        Optional<ExternalIdentity> known =
                identities.findByProviderAndSubject(identity.provider().sessionMethod(), identity.subject());
        if (known.isPresent()) {
            if (!known.get().getUserId().equals(user.getId())) {
                throw new ApiException(
                        HttpStatus.CONFLICT,
                        ErrorCode.OAUTH_IDENTITY_IN_USE,
                        "This provider account belongs to another user");
            }
            return;
        }
        if (identities
                .findByUserIdAndProvider(user.getId(), identity.provider().sessionMethod())
                .isPresent()) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorCode.OAUTH_PROVIDER_ALREADY_LINKED,
                    "Another account of this provider is already linked");
        }
        identities.save(new ExternalIdentity(
                user.getId(), identity.provider().sessionMethod(), identity.subject(), identity.email(), now));
        notifier.providerAdded(user, identity.provider());
    }

    @Transactional
    public void unlink(int userId, UUID sid, OAuthProvider provider) {
        // Locked before counting, so that two removals cannot both see the other method still there.
        User user = users.lockById(userId).orElseThrow();
        requireMayChange(user, sid);
        ExternalIdentity identity = identities
                .findByUserIdAndProvider(userId, provider.sessionMethod())
                .orElseThrow(() ->
                        new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "This provider is not linked"));
        if (isLastMethod(user)) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    ErrorCode.LAST_SIGN_IN_METHOD,
                    "This is the only way to sign in to the account");
        }
        identities.delete(identity);
        // Whoever got in through this provider is signed out; the session asking for the removal stays.
        sessions.revokeOpenedWith(userId, provider.sessionMethod(), sid);
        notifier.providersRemoved(user, List.of(provider));
    }

    private void requireMayChange(User user, UUID sid) {
        if (user.getRole() == Role.ADMIN) {
            throw notAllowed();
        }
        requireRecentSignIn(sid);
    }

    /** Adding or removing a way to sign in needs a sign-in from the last few minutes. */
    public void requireRecentSignIn(UUID sid) {
        if (!sessions.signedInWithin(sid, reauthWindow)) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN, ErrorCode.REAUTH_REQUIRED, "Sign in again to change how you sign in");
        }
    }

    /** True when removing one provider or passkey would leave no way in. Call it with the user locked. */
    public boolean isLastMethod(User user) {
        return user.getPassword() == null
                && identities.countByUserId(user.getId()) + passkeys.countByUserId(user.getId()) <= 1;
    }

    private static ApiException notAllowed() {
        return new ApiException(
                HttpStatus.FORBIDDEN, ErrorCode.OAUTH_NOT_ALLOWED, "This account cannot sign in with a provider");
    }

    private static ApiException flowExpired() {
        return new ApiException(
                HttpStatus.BAD_REQUEST, ErrorCode.OAUTH_FLOW_EXPIRED, "The request took too long or the session ended");
    }
}
