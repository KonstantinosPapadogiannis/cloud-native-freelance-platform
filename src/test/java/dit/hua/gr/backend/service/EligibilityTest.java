package dit.hua.gr.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.ReviewRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** The reason codes the write paths refuse with, asked without performing the action. */
class EligibilityTest {

    private final User admin = user(1, Role.ADMIN);
    private final User owner = user(2, Role.CLIENT);
    private final User assigned = user(3, Role.FREELANCER);
    private final User stranger = user(4, Role.FREELANCER);

    private static User user(int id, Role role) {
        User u = new User();
        u.setId(id);
        u.setUsername("u" + id);
        u.setRole(role);
        return u;
    }

    private Project project(ProjectStatus status, User freelancer) {
        Project p = new Project();
        p.setId(10);
        p.setClient(owner);
        p.setFreelancer(freelancer);
        p.setProjectStatus(status);
        return p;
    }

    @Test
    void canTransition_pendingToApproved_byOwner_isRefusedWithForbidden() {
        var machine = new ProjectStateMachine(Clock.fixed(Instant.parse("2026-12-03T10:00:00Z"), ZoneOffset.UTC));

        Eligibility result = machine.canTransition(project(ProjectStatus.PENDING, null), ProjectStatus.APPROVED, owner);

        assertThat(result.allowed()).isFalse();
        assertThat(result.reasons()).containsExactly(ErrorCode.FORBIDDEN);
    }

    @Test
    void canTransition_pendingToApproved_byAdmin_isAllowed() {
        var machine = new ProjectStateMachine(Clock.fixed(Instant.parse("2026-12-03T10:00:00Z"), ZoneOffset.UTC));

        Eligibility result = machine.canTransition(project(ProjectStatus.PENDING, null), ProjectStatus.APPROVED, admin);

        assertThat(result).isEqualTo(Eligibility.ok());
    }

    @Test
    void canTransition_completedToPending_isWrongState() {
        var machine = new ProjectStateMachine(Clock.fixed(Instant.parse("2026-12-03T10:00:00Z"), ZoneOffset.UTC));

        Eligibility result =
                machine.canTransition(project(ProjectStatus.COMPLETED, assigned), ProjectStatus.PENDING, admin);

        assertThat(result.reasons()).containsExactly(ErrorCode.PROJECT_WRONG_STATE);
    }

    @Test
    void canApply_toNonApprovedProject_returnsProjectWrongState() {
        var service = applicationService(mock(ApplicationRepository.class));

        Eligibility result = service.canApply(project(ProjectStatus.PENDING, null), stranger);

        assertThat(result.reasons()).containsExactly(ErrorCode.PROJECT_WRONG_STATE);
    }

    @Test
    void canApply_twice_returnsApplicationDuplicate() {
        var applications = mock(ApplicationRepository.class);
        Project project = project(ProjectStatus.APPROVED, null);
        when(applications.existsByProjectAndFreelancer(project, stranger)).thenReturn(true);

        Eligibility result = applicationService(applications).canApply(project, stranger);

        assertThat(result.reasons()).containsExactly(ErrorCode.APPLICATION_DUPLICATE);
    }

    @Test
    void canApply_toApprovedProjectFirstTime_isAllowed() {
        var service = applicationService(mock(ApplicationRepository.class));

        assertThat(service.canApply(project(ProjectStatus.APPROVED, null), stranger)
                        .allowed())
                .isTrue();
    }

    private ApplicationService applicationService(ApplicationRepository applications) {
        return new ApplicationService(
                applications,
                mock(ProjectRepository.class),
                mock(ProjectService.class),
                mock(ProjectStateMachine.class),
                mock(NotificationService.class),
                mock(RowLocks.class));
    }

    private ReviewService reviewService(ReviewRepository reviews) {
        return new ReviewService(
                reviews, mock(ProjectRepository.class), mock(NotificationService.class), mock(ProfileMapper.class));
    }

    @Test
    void canReview_beforeCompletion_returnsProjectWrongState() {
        Eligibility result = reviewService(mock(ReviewRepository.class))
                .canReview(project(ProjectStatus.IN_PROGRESS, assigned), owner);

        assertThat(result.reasons()).containsExactly(ErrorCode.PROJECT_WRONG_STATE);
    }

    @Test
    void canReview_byOutsider_returnsForbidden() {
        Eligibility result = reviewService(mock(ReviewRepository.class))
                .canReview(project(ProjectStatus.COMPLETED, assigned), stranger);

        assertThat(result.reasons()).containsExactly(ErrorCode.FORBIDDEN);
    }

    @Test
    void canReview_twice_returnsReviewDuplicate() {
        var reviews = mock(ReviewRepository.class);
        Project project = project(ProjectStatus.COMPLETED, assigned);
        when(reviews.existsByProjectAndAuthor(project, owner)).thenReturn(true);

        Eligibility result = reviewService(reviews).canReview(project, owner);

        assertThat(result.reasons()).containsExactly(ErrorCode.REVIEW_DUPLICATE);
    }

    @Test
    void canReview_byAssignedFreelancerAfterCompletion_isAllowed() {
        Eligibility result = reviewService(mock(ReviewRepository.class))
                .canReview(project(ProjectStatus.COMPLETED, assigned), assigned);

        assertThat(result.allowed()).isTrue();
    }

    private ChatThreads threads(UserRepository users, ApplicationRepository applications) {
        return new ChatThreads(mock(ProjectRepository.class), applications, mock(ChatMessageRepository.class), users);
    }

    @Test
    void canOpen_chatForUnrelatedFreelancer_isRefused() {
        var users = mock(UserRepository.class);
        when(users.findByUsername("u4")).thenReturn(Optional.of(stranger));
        var applications = mock(ApplicationRepository.class);

        Eligibility result =
                threads(users, applications).canOpen(project(ProjectStatus.APPROVED, null), "u4", user(9, Role.CLIENT));

        assertThat(result.allowed()).isFalse();
        assertThat(result.reasons()).containsExactly(ErrorCode.FORBIDDEN);
    }

    @Test
    void canOpen_chatOfAssignedFreelancerOnInProgressProject_isAllowed() {
        var users = mock(UserRepository.class);
        Eligibility result = threads(users, mock(ApplicationRepository.class))
                .canOpen(project(ProjectStatus.IN_PROGRESS, assigned), null, assigned);

        assertThat(result.allowed()).isTrue();
    }

    @Test
    void canOpen_chatOfAssignedFreelancerOnCompletedProject_isChatUnavailable() {
        var users = mock(UserRepository.class);
        Eligibility result = threads(users, mock(ApplicationRepository.class))
                .canOpen(project(ProjectStatus.COMPLETED, assigned), null, owner);

        assertThat(result.reasons()).containsExactly(ErrorCode.CHAT_UNAVAILABLE);
    }
}
