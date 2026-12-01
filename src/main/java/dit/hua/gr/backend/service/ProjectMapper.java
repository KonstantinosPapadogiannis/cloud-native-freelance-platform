package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ProjectDetailDTO;
import dit.hua.gr.backend.model.Project;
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
}
