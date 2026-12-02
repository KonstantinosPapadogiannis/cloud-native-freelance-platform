package dit.hua.gr.backend.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.ProfileMapper;
import java.time.LocalDate;

public class ProjectResponseDTO {

    private Integer id;
    private String title;
    private String description;
    private Double budget;
    private String deadline;
    private String client_username;
    private ProjectStatus projectStatus;
    private String posted_at;
    private String imageUrl;
    /** The admin's note on the decision. Filled only for the owner's own list. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private String statusReason;

    public ProjectResponseDTO(
            Integer id,
            String title,
            String description,
            Double budget,
            LocalDate deadline,
            String client_username,
            ProjectStatus projectStatus,
            String posted_at,
            String imageUrl) {
        this.id = id;
        this.title = title;
        this.description = description;
        this.budget = budget;
        this.deadline = deadline.toString();
        this.client_username = client_username;
        this.projectStatus = projectStatus;
        this.posted_at = posted_at;
        this.imageUrl = imageUrl;
    }

    public Integer getId() {
        return id;
    }

    public void setId(Integer id) {
        this.id = id;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public Double getBudget() {
        return budget;
    }

    public void setBudget(Double budget) {
        this.budget = budget;
    }

    public String getDeadline() {
        return deadline;
    }

    public void setDeadline(String deadline) {
        this.deadline = deadline.substring(0, 10);
    }

    public String getClient_username() {
        return client_username;
    }

    public void setClient_username(String client_username) {
        this.client_username = client_username;
    }

    public ProjectStatus getProjectStatus() {
        return projectStatus;
    }

    public void setProjectStatus(ProjectStatus projectStatus) {
        this.projectStatus = projectStatus;
    }

    public String getPosted_at() {
        return posted_at;
    }

    public void setPosted_at(String posted_at) {
        this.posted_at = posted_at;
    }

    public String getImageUrl() {
        return imageUrl;
    }

    public void setImageUrl(String imageUrl) {
        this.imageUrl = imageUrl;
    }

    public String getStatusReason() {
        return statusReason;
    }

    public void setStatusReason(String statusReason) {
        this.statusReason = statusReason;
    }

    /** The client's public name and photo. */
    private String clientName;

    private String clientAvatarUrl;

    public String getClientName() {
        return clientName;
    }

    public String getClientAvatarUrl() {
        return clientAvatarUrl;
    }

    public ProjectResponseDTO withClient(User client) {
        this.clientName = client.publicName();
        this.clientAvatarUrl = ProfileMapper.avatarUrl(client.publicAvatarKey());
        return this;
    }
}
