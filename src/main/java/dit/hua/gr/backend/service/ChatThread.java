package dit.hua.gr.backend.service;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.User;

import java.util.Objects;

/**
 * One conversation as a particular user sees it. {@code freelancer} is null only for the client of a project
 * with nobody assigned who named no applicant. A null {@code block} means the user may send.
 */
public record ChatThread(Project project, User client, User freelancer, boolean readable, ChatBlock block) {

    public boolean canSend() {
        return block == null;
    }

    /** The other side of the conversation. Only valid when there is a freelancer. */
    public User counterpart(User user) {
        return Objects.equals(client.getId(), user.getId()) ? freelancer : client;
    }
}
