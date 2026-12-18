package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dit.hua.gr.backend.BackendApplication;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.AuthSession;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.SessionMethod;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.AuthSessionRepository;
import dit.hua.gr.backend.repository.UserRepository;
import dit.hua.gr.backend.service.AuthSessionService.SessionState;
import dit.hua.gr.backend.support.MutableClock;
import dit.hua.gr.backend.support.TestClockConfig;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.ContextConfiguration;

@DataJpaTest
@ContextConfiguration(classes = BackendApplication.class)
@ActiveProfiles("test")
@Import({AuthSessionService.class, JwtService.class, TestClockConfig.class})
class AuthSessionServiceTest {

    @Autowired
    private AuthSessionService sessions;

    @Autowired
    private AuthSessionRepository rows;

    @Autowired
    private UserRepository users;

    @Autowired
    private JwtService jwt;

    @Autowired
    private MutableClock clock;

    private User anna;
    private User nikos;

    @BeforeEach
    void setUp() {
        clock.reset();
        clock.freeze();
        anna = users.save(user("anna"));
        nikos = users.save(user("nikos"));
    }

    private static User user(String name) {
        User u = new User();
        u.setUsername(name);
        u.setEmail(name + "@example.test");
        u.setPassword("{noop}x");
        u.setRole(Role.CLIENT);
        u.setVerified(true);
        return u;
    }

    private UUID start(User u) {
        return jwt.extractSessionId(sessions.start(u, SessionMethod.PASSWORD)).orElseThrow();
    }

    @Test
    void startStoresASessionAndPutsItsIdInTheToken() {
        Instant now = clock.instant();
        String token = sessions.start(anna, SessionMethod.PASSWORD);

        UUID sid = jwt.extractSessionId(token).orElseThrow();
        AuthSession row = rows.findById(sid).orElseThrow();
        assertThat(row.getUserId()).isEqualTo(anna.getId());
        assertThat(row.getMethod()).isEqualTo(SessionMethod.PASSWORD);
        assertThat(row.getCreatedAt()).isEqualTo(now);
        assertThat(row.getLastActivityAt()).isEqualTo(now);
        assertThat(row.getExpiresAt()).isEqualTo(now.plus(Duration.ofHours(24)));
        assertThat(row.getRevokedAt()).isNull();
        assertThat(jwt.extractUsername(token)).isEqualTo(anna.getUsername());
    }

    @Test
    void sessionIsActiveUntilThirtyIdleMinutes() {
        UUID sid = start(anna);

        clock.advance(Duration.ofMinutes(30).minusSeconds(1));
        assertThat(sessions.state(sid, anna.getId())).isEqualTo(SessionState.ACTIVE);
        clock.advance(Duration.ofSeconds(1));
        assertThat(sessions.state(sid, anna.getId())).isEqualTo(SessionState.IDLE);
    }

    @Test
    void touchMovesTheIdleDeadline() {
        UUID sid = start(anna);

        clock.advance(Duration.ofMinutes(20));
        assertThat(sessions.touch(sid, anna.getId()).expiresInSeconds()).isEqualTo(1800);
        assertThat(sessions.touch(sid, anna.getId()).idleTimeoutSeconds()).isEqualTo(1800);

        clock.advance(Duration.ofMinutes(30).minusSeconds(1));
        assertThat(sessions.state(sid, anna.getId())).isEqualTo(SessionState.ACTIVE);
        clock.advance(Duration.ofSeconds(1));
        assertThat(sessions.state(sid, anna.getId())).isEqualTo(SessionState.IDLE);
    }

    @Test
    void touchAfterIdleThrowsSessionIdle() {
        UUID sid = start(anna);
        Instant before = rows.findById(sid).orElseThrow().getLastActivityAt();

        clock.advance(Duration.ofMinutes(31));
        assertThatThrownBy(() -> sessions.touch(sid, anna.getId()))
                .isInstanceOfSatisfying(
                        ApiException.class, e -> assertThat(e.getCode()).isEqualTo(ErrorCode.SESSION_IDLE));
        assertThat(rows.findById(sid).orElseThrow().getLastActivityAt()).isEqualTo(before);
        assertThat(sessions.state(sid, anna.getId())).isEqualTo(SessionState.IDLE);
    }

    @Test
    void remainingNeverPassesTheMaxLifetime() {
        Instant started = clock.instant();
        UUID sid = start(anna);

        while (clock.instant().plus(Duration.ofMinutes(25)).isBefore(started.plus(Duration.ofMinutes(23 * 60 + 50)))) {
            clock.advance(Duration.ofMinutes(25));
            sessions.touch(sid, anna.getId());
        }
        clock.set(started.plus(Duration.ofMinutes(23 * 60 + 50)));
        assertThat(sessions.touch(sid, anna.getId()).expiresInSeconds()).isEqualTo(600);
        assertThat(sessions.status(sid).expiresInSeconds()).isEqualTo(600);

        clock.set(started.plus(Duration.ofHours(24)));
        assertThat(sessions.state(sid, anna.getId())).isEqualTo(SessionState.ENDED);
    }

    @Test
    void revokedAndForeignSessionsAreEnded() {
        UUID sid = start(anna);

        assertThat(sessions.state(sid, nikos.getId())).isEqualTo(SessionState.ENDED);
        assertThat(sessions.state(UUID.randomUUID(), anna.getId())).isEqualTo(SessionState.ENDED);

        sessions.revoke(sid, nikos.getId());
        assertThat(sessions.state(sid, anna.getId())).isEqualTo(SessionState.ACTIVE);

        sessions.revoke(sid, anna.getId());
        assertThat(sessions.state(sid, anna.getId())).isEqualTo(SessionState.ENDED);

        clock.advance(Duration.ofMinutes(31));
        assertThat(sessions.state(sid, anna.getId())).isEqualTo(SessionState.ENDED);
    }

    @Test
    void activeReturnsOnlyLiveSessions() {
        UUID idle = start(anna);
        clock.advance(Duration.ofMinutes(31));
        UUID live = start(anna);
        UUID revoked = start(nikos);
        sessions.revoke(revoked, nikos.getId());

        assertThat(sessions.active(List.of(idle, live, revoked, UUID.randomUUID())))
                .isEqualTo(Set.of(live));
        assertThat(sessions.active(List.of())).isEmpty();
    }

    @Test
    void purgeDeletesExpiredAndRevokedButKeepsIdle() {
        UUID expired = start(anna);
        clock.advance(Duration.ofHours(23));
        UUID idle = start(anna);
        clock.advance(Duration.ofMinutes(61));
        UUID live = start(nikos);
        UUID revoked = start(nikos);
        sessions.revoke(revoked, nikos.getId());

        assertThat(sessions.purge()).isEqualTo(2);
        assertThat(rows.findAllById(List.of(expired, idle, live, revoked)))
                .extracting(AuthSession::getId)
                .containsExactlyInAnyOrder(idle, live);
        assertThat(sessions.state(idle, anna.getId())).isEqualTo(SessionState.IDLE);
    }
}
