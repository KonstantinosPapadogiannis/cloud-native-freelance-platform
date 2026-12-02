package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.AuthSession;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.AuthSessionRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Server-side sign-in sessions. Requests only read them; the client reports real user activity through
 * {@link #touch}, so background polling never keeps an idle session alive.
 */
@Service
public class AuthSessionService {

    public enum SessionState {
        ACTIVE,
        IDLE,
        ENDED
    }

    public record SessionStatus(long idleTimeoutSeconds, long expiresInSeconds) {}

    private final AuthSessionRepository sessions;
    private final JwtService jwt;
    private final Clock clock;
    private final Duration idleTimeout;
    private final Duration maxLifetime;

    public AuthSessionService(
            AuthSessionRepository sessions,
            JwtService jwt,
            Clock clock,
            @Value("${app.session.idle-timeout:PT30M}") Duration idleTimeout,
            @Value("${app.session.max-lifetime:PT24H}") Duration maxLifetime) {
        this.sessions = sessions;
        this.jwt = jwt;
        this.clock = clock;
        this.idleTimeout = idleTimeout;
        this.maxLifetime = maxLifetime;
    }

    public Duration idleTimeout() {
        return idleTimeout;
    }

    /** Opens a session for a user who has just proved who they are and returns its token. */
    @Transactional
    public String start(User user, SessionMethod method) {
        Instant now = clock.instant();
        return start(user, method, now);
    }

    /** As above, for a proof given earlier: the recent sign-in check counts from {@code provedAt}. */
    @Transactional
    public String start(User user, SessionMethod method, Instant provedAt) {
        Instant now = clock.instant();
        AuthSession session = sessions.save(
                new AuthSession(UUID.randomUUID(), user.getId(), method, provedAt, now, now.plus(maxLifetime)));
        return jwt.generateToken(user, session);
    }

    @Transactional(readOnly = true)
    public SessionState state(UUID sid, int userId) {
        Instant now = clock.instant();
        return sessions.findById(sid)
                .filter(s -> s.getUserId() == userId
                        && s.getRevokedAt() == null
                        && s.getExpiresAt().isAfter(now))
                .map(s ->
                        s.getLastActivityAt().isAfter(now.minus(idleTimeout)) ? SessionState.ACTIVE : SessionState.IDLE)
                .orElse(SessionState.ENDED);
    }

    /** Whether the user proved who they are recently; activity does not count. */
    @Transactional(readOnly = true)
    public boolean signedInWithin(UUID sid, Duration window) {
        Instant since = clock.instant().minus(window);
        return sessions.findById(sid).map(s -> s.getCreatedAt().isAfter(since)).orElse(false);
    }

    /** Time left without extending it. */
    @Transactional(readOnly = true)
    public SessionStatus status(UUID sid) {
        AuthSession session = sessions.findById(sid)
                .orElseThrow(
                        () -> new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Session ended"));
        return statusOf(session, clock.instant());
    }

    /** Records user activity. An idle, revoked or expired session stays that way. */
    @Transactional
    public SessionStatus touch(UUID sid, int userId) {
        Instant now = clock.instant();
        if (sessions.touch(sid, userId, now, now.minus(idleTimeout)) == 0) {
            if (state(sid, userId) == SessionState.IDLE) {
                throw new ApiException(
                        HttpStatus.UNAUTHORIZED, ErrorCode.SESSION_IDLE, "Session ended after inactivity");
            }
            throw new ApiException(HttpStatus.UNAUTHORIZED, ErrorCode.UNAUTHENTICATED, "Session ended");
        }
        return status(sid);
    }

    @Transactional
    public void revoke(UUID sid, int userId) {
        sessions.revoke(sid, userId, clock.instant());
    }

    /** Ends the sessions opened one particular way, except the one asking. */
    @Transactional
    public void revokeOpenedWith(int userId, SessionMethod method, UUID keep) {
        sessions.revokeOpenedWith(userId, method, keep, clock.instant());
    }

    /** The live sessions among these ids, in one query. */
    @Transactional(readOnly = true)
    public Set<UUID> active(Collection<UUID> sids) {
        if (sids.isEmpty()) {
            return Set.of();
        }
        Instant now = clock.instant();
        return new HashSet<>(sessions.findActive(sids, now, now.minus(idleTimeout)));
    }

    @Scheduled(cron = "${app.session.purge-cron:0 15 * * * *}")
    @Transactional
    public int purge() {
        return sessions.deleteEnded(clock.instant());
    }

    private SessionStatus statusOf(AuthSession session, Instant now) {
        Instant idleDeadline = session.getLastActivityAt().plus(idleTimeout);
        Instant deadline = idleDeadline.isBefore(session.getExpiresAt()) ? idleDeadline : session.getExpiresAt();
        long left = Math.max(0, Duration.between(now, deadline).toSeconds());
        return new SessionStatus(idleTimeout.toSeconds(), left);
    }
}
