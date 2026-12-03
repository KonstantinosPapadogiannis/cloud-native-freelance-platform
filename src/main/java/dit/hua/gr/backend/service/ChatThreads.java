package dit.hua.gr.backend.service;

import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Application;
import dit.hua.gr.backend.model.ApplicationStatus;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ApplicationRepository;
import dit.hua.gr.backend.repository.ChatMessageRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.UserRepository;
import java.util.Objects;
import java.util.Optional;
import org.hibernate.Hibernate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The single place that decides who may read and write which conversation. REST, the socket frames and the
 * inbox all ask here. A conversation belongs to one (project, freelancer) pair.
 */
@Component
public class ChatThreads {
    private final ProjectRepository projects;
    private final ApplicationRepository applications;
    private final ChatMessageRepository messages;
    private final UserRepository users;

    public ChatThreads(
            ProjectRepository projects,
            ApplicationRepository applications,
            ChatMessageRepository messages,
            UserRepository users) {
        this.projects = projects;
        this.applications = applications;
        this.messages = messages;
        this.users = users;
    }

    /**
     * The conversation, or empty when it is none of the caller's business. Without a freelancer username the
     * client means the assignee and anyone else means themselves.
     */
    @Transactional(readOnly = true)
    public Optional<ChatThread> find(Integer projectId, String freelancerUsername, User caller) {
        return projects.findById(projectId).flatMap(p -> resolve(p, freelancerUsername, caller));
    }

    /**
     * Whether the caller may use the conversation of this project: FORBIDDEN when it is none of their business,
     * CHAT_UNAVAILABLE when they are a party but it is closed for sending.
     */
    @Transactional(readOnly = true)
    public Eligibility canOpen(Project project, String freelancerUsername, User caller) {
        return resolve(project, freelancerUsername, caller)
                .map(thread -> thread.canSend() ? Eligibility.ok() : Eligibility.refused(ErrorCode.CHAT_UNAVAILABLE))
                .orElseGet(() -> Eligibility.refused(ErrorCode.FORBIDDEN));
    }

    private Optional<ChatThread> resolve(Project project, String freelancerUsername, User caller) {
        boolean isClient = same(project.getClient(), caller);
        User freelancer;
        if (freelancerUsername != null) {
            freelancer = users.findByUsername(freelancerUsername).orElse(null);
            if (freelancer == null) {
                return Optional.empty();
            }
        } else {
            freelancer = isClient ? project.getFreelancer() : caller;
        }
        if (!isClient && !same(freelancer, caller)) {
            return Optional.empty();
        }
        if (freelancer == null) {
            return Optional.of(thread(project, null, true, ChatBlock.NOT_ASSIGNED));
        }
        if (same(project.getFreelancer(), freelancer)) {
            return Optional.of(thread(
                    project,
                    freelancer,
                    true,
                    project.getProjectStatus() == ProjectStatus.IN_PROGRESS ? null : ChatBlock.PROJECT_CLOSED));
        }
        Application application =
                applications.findByProjectAndFreelancer(project, freelancer).orElse(null);
        if (application == null) {
            return Optional.empty();
        }
        boolean started = messages.existsByProjectAndFreelancer(project, freelancer);
        boolean readable = isClient || started;
        ChatBlock block;
        if (application.getApplicationStatus() == ApplicationStatus.REJECTED) {
            if (!readable) {
                return Optional.empty();
            }
            block = ChatBlock.APPLICATION_REJECTED;
        } else if (application.getApplicationStatus() != ApplicationStatus.WAITING
                || project.getProjectStatus() != ProjectStatus.APPROVED) {
            block = ChatBlock.PROJECT_CLOSED;
        } else {
            block = readable ? null : ChatBlock.AWAITING_CLIENT;
        }
        return Optional.of(thread(project, freelancer, readable, block));
    }

    /** Callers read the users after the transaction, so lazy references are resolved here. */
    private static ChatThread thread(Project project, User freelancer, boolean readable, ChatBlock block) {
        return new ChatThread(
                project,
                (User) Hibernate.unproxy(project.getClient()),
                (User) Hibernate.unproxy(freelancer),
                readable,
                block);
    }

    private static boolean same(User a, User b) {
        return a != null && b != null && Objects.equals(a.getId(), b.getId());
    }
}
