package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.PostProjectDTO;
import dit.hua.gr.backend.dto.ProjectDetailDTO;
import dit.hua.gr.backend.dto.ProjectResponseDTO;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.util.IsoTime;
import org.springframework.stereotype.Component;

@Component
public class ProjectMapper {

    public ProjectDetailDTO toDetail(Project p) {
        return new ProjectDetailDTO(
                p.getId(),
                p.getTitle(),
                p.getDescription(),
                p.getBudget(),
                p.getDeadline(),
                p.getClient() == null ? null : p.getClient().getUsername(),
                p.getFreelancer() == null ? null : p.getFreelancer().getUsername(),
                p.getProjectStatus(),
                p.getStatusReason(),
                p.getStatusChangedAt(),
                p.getCreated_at(),
                ProfileMapper.avatarUrl(p.getImageKey()),
                p.getClient() == null ? null : p.getClient().publicName(),
                p.getFreelancer() == null ? null : p.getFreelancer().publicName());
    }

    /** The list-row shape shared by the project endpoints. */
    public ProjectResponseDTO toResponse(Project p) {
        return new ProjectResponseDTO(
                        p.getId(),
                        p.getTitle(),
                        p.getDescription(),
                        p.getBudget(),
                        p.getDeadline(),
                        p.getClient().getUsername(),
                        p.getProjectStatus(),
                        IsoTime.format(p.getCreated_at()),
                        ProfileMapper.avatarUrl(p.getImageKey()))
                .withClient(p.getClient());
    }

    /** The shape freelancers see when browsing approved projects. */
    public PostProjectDTO toPost(Project p) {
        return new PostProjectDTO(
                        p.getId(),
                        p.getTitle(),
                        p.getDescription(),
                        p.getBudget(),
                        p.getDeadline(),
                        p.getClient().getUsername(),
                        p.getProjectStatus(),
                        ProfileMapper.avatarUrl(p.getImageKey()))
                .withClient(p.getClient());
    }
}
