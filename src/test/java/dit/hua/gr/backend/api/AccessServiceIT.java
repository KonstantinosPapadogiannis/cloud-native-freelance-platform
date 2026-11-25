package dit.hua.gr.backend.api;

import static org.assertj.core.api.Assertions.assertThat;

import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.security.AccessService;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

class AccessServiceIT extends ApiTestBase {

    @Autowired AccessService access;
    @Autowired ApplicationRepository applications;

    User admin, client, otherClient, applicant, otherFreelancer;
    Project project;
    Application application;

    @BeforeEach
    void setUp() {
        admin = createUser("admin", Role.ADMIN, true);
        client = createUser("client", Role.CLIENT, true);
        otherClient = createUser("client2", Role.CLIENT, true);
        applicant = createUser("freelancer", Role.FREELANCER, true);
        otherFreelancer = createUser("freelancer2", Role.FREELANCER, true);
        project = createProject(client, ProjectStatus.APPROVED);
        Application a = new Application();
        a.setProject(project);
        a.setFreelancer(applicant);
        a.setCover_letter("hello");
        a.setCreated_at(java.time.LocalDateTime.now());
        application = applications.save(a);
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private void login(User u) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(u, null, u.getAuthorities()));
    }

    @Test
    void projectOwnerIsOnlyTheProjectClient() {
        Long id = project.getId().longValue();
        login(client);
        assertThat(access.isProjectOwner(id)).isTrue();
        login(otherClient);
        assertThat(access.isProjectOwner(id)).isFalse();
        login(admin);
        assertThat(access.isProjectOwner(id)).isFalse();
        login(applicant);
        assertThat(access.isProjectOwner(id)).isFalse();
    }

    @Test
    void unknownIdsAndAnonymousAreDenied() {
        assertThat(access.isProjectOwner(project.getId().longValue())).isFalse();
        login(client);
        assertThat(access.isProjectOwner(999_999L)).isFalse();
        assertThat(access.canDownloadCv(999_999L)).isFalse();
    }

    @Test
    void anonymousTokenIsDeniedEverywhere() {
        SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.AnonymousAuthenticationToken(
                        "key", "anonymousUser",
                        org.springframework.security.core.authority.AuthorityUtils
                                .createAuthorityList("ROLE_ANONYMOUS")));
        Long pid = project.getId().longValue();
        Long aid = application.getId().longValue();
        assertThat(access.isProjectOwner(pid)).isFalse();
        assertThat(access.isApplicant(aid)).isFalse();
        assertThat(access.canDownloadCv(aid)).isFalse();
        assertThat(access.canViewProject(pid)).isFalse();
    }

    @Test
    void anonymousTokenIsDeniedEvenWhenAUserWithThatNameExists() {
        User ghost = createUser("anonymousUser", Role.ADMIN, true);
        ghost.setUsername("anonymousUser");
        users.save(ghost);
        SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.AnonymousAuthenticationToken(
                        "key", "anonymousUser",
                        org.springframework.security.core.authority.AuthorityUtils
                                .createAuthorityList("ROLE_ANONYMOUS")));
        assertThat(access.canViewProject(project.getId().longValue())).isFalse();
        assertThat(access.canDownloadCv(application.getId().longValue())).isFalse();
    }

    @Test
    void outOfRangeIdsAreDeniedWithoutThrowing() {
        login(admin);
        for (Long id : new Long[] {Long.MAX_VALUE, Long.MIN_VALUE, 3_000_000_000L}) {
            assertThat(access.isProjectOwner(id)).isFalse();
            assertThat(access.isApplicant(id)).isFalse();
            assertThat(access.canDownloadCv(id)).isFalse();
            assertThat(access.canViewProject(id)).isFalse();
        }
    }

    @Test
    void applicantIsOnlyTheApplicationFreelancer() {
        Long id = application.getId().longValue();
        login(applicant);
        assertThat(access.isApplicant(id)).isTrue();
        login(otherFreelancer);
        assertThat(access.isApplicant(id)).isFalse();
        login(client);
        assertThat(access.isApplicant(id)).isFalse();
    }

    @Test
    void cvDownloadIsLimitedToAdminProjectClientAndApplicant() {
        Long id = application.getId().longValue();
        login(admin);
        assertThat(access.canDownloadCv(id)).isTrue();
        login(client);
        assertThat(access.canDownloadCv(id)).isTrue();
        login(applicant);
        assertThat(access.canDownloadCv(id)).isTrue();
        login(otherFreelancer);
        assertThat(access.canDownloadCv(id)).isFalse();
        login(otherClient);
        assertThat(access.canDownloadCv(id)).isFalse();
    }

    @Test
    void projectVisibilityDependsOnStatusAndRelation() {
        Long approved = project.getId().longValue();
        Long pending = createProject(client, ProjectStatus.PENDING).getId().longValue();
        login(otherFreelancer);
        assertThat(access.canViewProject(approved)).isTrue();
        assertThat(access.canViewProject(pending)).isFalse();
        login(client);
        assertThat(access.canViewProject(pending)).isTrue();
        login(admin);
        assertThat(access.canViewProject(pending)).isTrue();
        login(otherClient);
        assertThat(access.canViewProject(pending)).isFalse();
    }

    @Test
    void chatParticipantIsOnlyTheClientAndTheAssignedFreelancer() {
        project.setFreelancer(applicant);
        project.setProjectStatus(ProjectStatus.IN_PROGRESS);
        projects.save(project);
        Long id = project.getId().longValue();

        login(client);
        assertThat(access.isChatParticipant(id)).isTrue();
        login(applicant);
        assertThat(access.isChatParticipant(id)).isTrue();
        login(otherFreelancer);
        assertThat(access.isChatParticipant(id)).isFalse();
        login(otherClient);
        assertThat(access.isChatParticipant(id)).isFalse();
        login(admin);
        assertThat(access.isChatParticipant(id)).isFalse();
        login(client);
        assertThat(access.isChatParticipant(999999L)).isFalse();
        SecurityContextHolder.clearContext();
        assertThat(access.isChatParticipant(id)).isFalse();
    }
}
