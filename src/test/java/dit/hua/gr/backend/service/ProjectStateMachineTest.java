package dit.hua.gr.backend.service;

import static dit.hua.gr.backend.model.ProjectStatus.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpStatus;

class ProjectStateMachineTest {

    private enum Who {
        ADMIN,
        OWNER,
        ASSIGNED,
        OTHER_CLIENT,
        OTHER_FREELANCER,
        JOB
    }

    private record Edge(ProjectStatus from, ProjectStatus to) {}

    /** The full specification: allowed edges and which actors may take them. */
    private static final Map<Edge, Set<Who>> ALLOWED = Map.of(
            new Edge(PENDING, APPROVED), Set.of(Who.ADMIN),
            new Edge(PENDING, DENIED), Set.of(Who.ADMIN),
            new Edge(DENIED, PENDING), Set.of(Who.OWNER),
            new Edge(APPROVED, IN_PROGRESS), Set.of(Who.OWNER),
            new Edge(APPROVED, EXPIRED), Set.of(Who.JOB),
            new Edge(PENDING, EXPIRED), Set.of(Who.JOB),
            new Edge(IN_PROGRESS, COMPLETED), Set.of(Who.ADMIN, Who.OWNER, Who.ASSIGNED));

    private static final Instant NOW = Instant.parse("2026-12-02T10:15:30Z");

    private final ProjectStateMachine machine = new ProjectStateMachine(Clock.fixed(NOW, ZoneOffset.UTC));
    private final User admin = user(1, Role.ADMIN);
    private final User owner = user(2, Role.CLIENT);
    private final User assigned = user(3, Role.FREELANCER);
    private final User otherClient = user(4, Role.CLIENT);
    private final User otherFreelancer = user(5, Role.FREELANCER);

    private static User user(int id, Role role) {
        User u = new User();
        u.setId(id);
        u.setUsername("u" + id);
        u.setRole(role);
        return u;
    }

    private User actor(Who who) {
        return switch (who) {
            case ADMIN -> admin;
            case OWNER -> owner;
            case ASSIGNED -> assigned;
            case OTHER_CLIENT -> otherClient;
            case OTHER_FREELANCER -> otherFreelancer;
            case JOB -> null;
        };
    }

    private Project project(ProjectStatus status) {
        Project p = new Project();
        p.setClient(owner);
        p.setFreelancer(assigned);
        p.setProjectStatus(status);
        return p;
    }

    static Stream<org.junit.jupiter.params.provider.Arguments> matrix() {
        return Stream.of(ProjectStatus.values())
                .flatMap(from -> Stream.of(ProjectStatus.values())
                        .flatMap(to -> Stream.of(Who.values())
                                .map(who -> org.junit.jupiter.params.provider.Arguments.of(from, to, who))));
    }

    @ParameterizedTest(name = "{0} -> {1} by {2}")
    @MethodSource("matrix")
    void everyCombinationFollowsTheSpecification(ProjectStatus from, ProjectStatus to, Who who) {
        Project p = project(from);
        Set<Who> allowedActors = ALLOWED.get(new Edge(from, to));
        String reason = "a reason";

        if (allowedActors == null) {
            assertThatThrownBy(() -> machine.transition(p, to, actor(who), reason))
                    .isInstanceOfSatisfying(ApiException.class, e -> {
                        assertThat(e.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                        assertThat(e.getCode()).isEqualTo(ErrorCode.PROJECT_WRONG_STATE);
                    });
            assertThat(p.getProjectStatus()).isEqualTo(from);
        } else if (!allowedActors.contains(who)) {
            assertThatThrownBy(() -> machine.transition(p, to, actor(who), reason))
                    .isInstanceOfSatisfying(ApiException.class, e -> {
                        assertThat(e.getStatus()).isEqualTo(HttpStatus.FORBIDDEN);
                        assertThat(e.getCode()).isEqualTo(ErrorCode.FORBIDDEN);
                    });
            assertThat(p.getProjectStatus()).isEqualTo(from);
        } else {
            Project result = machine.transition(p, to, actor(who), reason);
            assertThat(result.getProjectStatus()).isEqualTo(to);
            assertThat(result.getStatusReason()).isEqualTo(reason);
            assertThat(result.getStatusChangedAt()).isEqualTo(NOW);
        }
    }

    @Test
    void reviewRequiresAReason() {
        for (ProjectStatus target : List.of(APPROVED, DENIED)) {
            for (String reason : new String[] {null, "", "   "}) {
                Project p = project(PENDING);
                assertThatThrownBy(() -> machine.transition(p, target, admin, reason))
                        .isInstanceOfSatisfying(ApiException.class, e -> {
                            assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                            assertThat(e.getCode()).isEqualTo(ErrorCode.REASON_REQUIRED);
                        });
                assertThat(p.getProjectStatus()).isEqualTo(PENDING);
            }
        }
    }

    @Test
    void transitionsWithoutAReasonStoreNull() {
        Project p = project(APPROVED);
        machine.transition(p, IN_PROGRESS, owner, null);
        assertThat(p.getStatusReason()).isNull();
        assertThat(p.getStatusChangedAt()).isEqualTo(NOW);
    }
}
