package dit.hua.gr.backend.service;

import com.fasterxml.jackson.annotation.JsonProperty;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.ExternalIdentity;
import dit.hua.gr.backend.model.OAuthTicket;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.oauth.OAuthProvider;
import dit.hua.gr.backend.oauth.ProviderIdentity;
import dit.hua.gr.backend.repository.ExternalIdentityRepository;
import dit.hua.gr.backend.repository.OAuthTicketRepository;
import dit.hua.gr.backend.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/**
 * What happens after a provider says who signed in. A user is recognised only by the provider's permanent
 * identifier; a matching email never joins two accounts.
 */
@Service
public class OAuthSignInService {

    public static final Duration TICKET_LIFETIME = Duration.ofMinutes(1);
    public static final Duration SIGN_UP_LIFETIME = Duration.ofMinutes(15);

    /** The one-time code the browser will exchange. */
    public record Ticket(String code) {
    }

    public sealed interface SessionResult {
    }

    public record SignedIn(String status, String token, Role role,
                           @JsonProperty("isVerified") boolean isVerified) implements SessionResult {
    }

    public record RegistrationRequired(String status, String provider, String email,
                                       boolean emailLocked) implements SessionResult {
    }

    /** @param formTicket the code the sign-up form continues under, when a new one was issued */
    public record Exchange(SessionResult body, String formTicket) {
    }

    private final ExternalIdentityRepository identities;
    private final OAuthTicketRepository tickets;
    private final UserRepository users;
    private final AuthSessionService sessions;
    private final Clock clock;

    public OAuthSignInService(ExternalIdentityRepository identities, OAuthTicketRepository tickets,
                              UserRepository users, AuthSessionService sessions, Clock clock) {
        this.identities = identities;
        this.tickets = tickets;
        this.users = users;
        this.sessions = sessions;
        this.clock = clock;
    }

    @Transactional
    public Ticket complete(ProviderIdentity identity) {
        String code = PasswordResetTokens.generate();
        String hash = PasswordResetTokens.hash(code);
        Instant expiresAt = clock.instant().plus(TICKET_LIFETIME);
        Optional<ExternalIdentity> known = identities.findByProviderAndSubject(
                identity.provider().sessionMethod(), identity.subject());
        if (known.isPresent()) {
            User user = users.findById(known.get().getUserId()).orElseThrow(OAuthSignInService::flowExpired);
            refuseAdmin(user);
            // Approval is checked at the exchange, which answers the frontend the way password sign-in does.
            tickets.save(OAuthTicket.signIn(hash, identity.provider().sessionMethod(), identity.subject(), user,
                    expiresAt));
        } else {
            if (identity.email() != null && users.existsByEmailIgnoreCase(identity.email())) {
                throw new ApiException(HttpStatus.CONFLICT, ErrorCode.OAUTH_EMAIL_IN_USE,
                        "Email is already registered");
            }
            tickets.save(OAuthTicket.signUp(hash, identity.provider().sessionMethod(), identity.subject(),
                    identity.email(), identity.emailVerified(), expiresAt));
        }
        return new Ticket(code);
    }

    /** A refused ticket is still spent, so the deletion commits even when the answer is an error. */
    @Transactional(noRollbackFor = ApiException.class)
    public Exchange exchange(String ticketCode) {
        OAuthTicket ticket = liveTicket(ticketCode);
        String provider = OAuthProvider.of(ticket.getProvider()).slug();
        switch (ticket.getKind()) {
            case SIGN_IN -> {
                tickets.delete(ticket);
                return new Exchange(signIn(ticket), null);
            }
            case SIGN_UP -> {
                String formCode = PasswordResetTokens.generate();
                tickets.delete(ticket);
                tickets.save(ticket.toForm(PasswordResetTokens.hash(formCode),
                        clock.instant().plus(SIGN_UP_LIFETIME)));
                return new Exchange(registration(provider, ticket), formCode);
            }
            // The sign-up page was reloaded.
            default -> {
                return new Exchange(registration(provider, ticket), null);
            }
        }
    }

    private OAuthTicket liveTicket(String code) {
        if (code == null || code.isEmpty()) {
            throw flowExpired();
        }
        OAuthTicket ticket = tickets.lockByCodeHash(PasswordResetTokens.hash(code))
                .orElseThrow(OAuthSignInService::flowExpired);
        if (!ticket.getExpiresAt().isAfter(clock.instant())) {
            tickets.delete(ticket);
            throw flowExpired();
        }
        return ticket;
    }

    private SignedIn signIn(OAuthTicket ticket) {
        // Locked, so that removing the provider or resetting the password cannot run between the checks and the session.
        User user = users.lockById(ticket.getUserId())
                .filter(u -> u.getTokenVersion() == ticket.getTokenVersion())
                .orElseThrow(OAuthSignInService::flowExpired);
        ExternalIdentity identity = identities.findByProviderAndSubject(ticket.getProvider(), ticket.getSubject())
                .filter(i -> i.getUserId().equals(user.getId()))
                .orElseThrow(OAuthSignInService::flowExpired);
        refuseAdmin(user);
        if (!user.isVerified()) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.ACCOUNT_PENDING, "Account is awaiting approval");
        }
        identity.markUsed(clock.instant());
        return new SignedIn("SIGNED_IN", sessions.start(user, ticket.getProvider()), user.getRole(), true);
    }

    private static RegistrationRequired registration(String provider, OAuthTicket ticket) {
        return new RegistrationRequired("REGISTRATION_REQUIRED", provider, ticket.getEmail(),
                ticket.isEmailVerified());
    }

    private static void refuseAdmin(User user) {
        if (user.getRole() == Role.ADMIN) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.OAUTH_NOT_ALLOWED,
                    "This account cannot sign in with a provider");
        }
    }

    private static ApiException flowExpired() {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.OAUTH_FLOW_EXPIRED,
                "The sign-in took too long or was already used");
    }
}
