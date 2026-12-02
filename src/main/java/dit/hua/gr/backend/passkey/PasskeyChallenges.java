package dit.hua.gr.backend.passkey;

import dit.hua.gr.backend.model.WebauthnChallenge;
import dit.hua.gr.backend.model.WebauthnChallenge.Purpose;
import dit.hua.gr.backend.repository.WebauthnChallengeRepository;
import dit.hua.gr.backend.service.PasswordResetTokens;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.web.webauthn.api.Bytes;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** The challenges of open ceremonies: each lives five minutes and works once. */
@Component
public class PasskeyChallenges {

    public static final Duration LIFETIME = Duration.ofMinutes(5);

    private final WebauthnChallengeRepository challenges;
    private final Clock clock;

    public PasskeyChallenges(WebauthnChallengeRepository challenges, Clock clock) {
        this.challenges = challenges;
        this.clock = clock;
    }

    /** Stores the challenge and returns the ticket the browser answers with. */
    @Transactional
    public String issue(Purpose purpose, Bytes challenge, Integer userId, UUID sessionId, Integer tokenVersion) {
        Instant now = clock.instant();
        challenges.deleteByExpiresAtBefore(now);
        String ticket = PasswordResetTokens.generate();
        challenges.save(new WebauthnChallenge(
                PasswordResetTokens.hash(ticket),
                purpose,
                challenge.toBase64UrlString(),
                userId,
                sessionId,
                tokenVersion,
                now.plus(LIFETIME)));
        return ticket;
    }

    /**
     * Uses up the ticket. Call it outside any other transaction, so that a ceremony that then fails cannot be
     * tried again with the same challenge.
     */
    @Transactional
    public Optional<WebauthnChallenge> consume(String ticket, Purpose purpose) {
        Optional<WebauthnChallenge> found =
                challenges.lockById(PasswordResetTokens.hash(ticket)).filter(c -> c.getPurpose() == purpose);
        found.ifPresent(challenges::delete);
        return found.filter(c -> c.getExpiresAt().isAfter(clock.instant()));
    }
}
