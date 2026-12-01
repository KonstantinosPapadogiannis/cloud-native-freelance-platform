package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.AuthenticationResponse;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.SignUpTicket;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.SignUpTicketRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/**
 * The page shown after a password sign-up waits with one of these instead of the password: it learns about the
 * approval and receives a session, once. The ticket lives in the browser tab only, and here only as a hash.
 */
@Service
public class SignUpTicketService {

    static final Duration LIFETIME = Duration.ofDays(7);

    private final SignUpTicketRepository tickets;
    private final AuthSessionService sessions;
    private final Clock clock;

    public SignUpTicketService(SignUpTicketRepository tickets, AuthSessionService sessions, Clock clock) {
        this.tickets = tickets;
        this.sessions = sessions;
        this.clock = clock;
    }

    @Transactional
    public String issue(User user) {
        Instant now = clock.instant();
        tickets.deleteExpired(now);
        String ticket = PasswordResetTokens.generate();
        tickets.save(new SignUpTicket(user, PasswordResetTokens.hash(ticket), now, now.plus(LIFETIME)));
        return ticket;
    }

    /**
     * Empty while the account waits for approval. Once approved, the ticket is spent and a session opens; it counts
     * as signed in when the password was given at sign-up, so it does not pass a recent sign-in check on its own.
     */
    @Transactional
    public Optional<AuthenticationResponse> redeem(String ticket) {
        SignUpTicket row = tickets.findByTokenHash(PasswordResetTokens.hash(ticket))
                .filter(t -> t.getExpiresAt().isAfter(clock.instant()))
                .orElseThrow(SignUpTicketService::unknown);
        User user = row.getUser();
        if (row.getTokenVersion() != user.getTokenVersion()) {
            // The password given at sign-up is no longer the account's: the ticket no longer proves anything.
            throw unknown();
        }
        if (!user.isVerified()) {
            return Optional.empty();
        }
        tickets.delete(row);
        String token = sessions.start(user, SessionMethod.PASSWORD, row.getCreatedAt());
        return Optional.of(new AuthenticationResponse(token, user.getRole(), true));
    }

    private static ApiException unknown() {
        return new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "No sign-up waits with this ticket");
    }
}
