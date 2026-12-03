package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.ReviewDTO;
import dit.hua.gr.backend.dto.ReviewRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.NotificationType;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.model.Review;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.ReviewRepository;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReviewService {

    private final ReviewRepository reviews;
    private final ProjectRepository projects;
    private final NotificationService notifications;
    private final ProfileMapper mapper;

    public ReviewService(
            ReviewRepository reviews,
            ProjectRepository projects,
            NotificationService notifications,
            ProfileMapper mapper) {
        this.reviews = reviews;
        this.projects = projects;
        this.notifications = notifications;
        this.mapper = mapper;
    }

    /** The client reviews the assigned freelancer and the freelancer reviews the client, once each. */
    @Transactional
    public ReviewDTO create(Integer projectId, User author, ReviewRequest request) {
        Project project = projects.findById(projectId)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project " + projectId + " not found"));
        Eligibility eligibility = canReview(project, author);
        if (!eligibility.allowed()) {
            throw eligibility.toException(
                    switch (eligibility.firstReason()) {
                        case PROJECT_WRONG_STATE -> "A project can be reviewed only after it is completed";
                        case FORBIDDEN -> "Only the client and the assigned freelancer can review this project";
                        default -> "You have already reviewed this project";
                    });
        }
        User target = targetFor(project, author);
        Review review = new Review();
        review.setProject(project);
        review.setAuthor(author);
        review.setTarget(target);
        review.setRating(request.rating());
        String comment = request.comment();
        review.setComment(comment == null || comment.isBlank() ? null : comment.trim());
        try {
            review = reviews.saveAndFlush(review);
        } catch (DataIntegrityViolationException e) {
            throw duplicate(); // two concurrent submissions: the unique constraint decides
        }
        notifications.notify(
                target,
                NotificationType.REVIEW_RECEIVED,
                Map.of(
                        "projectId",
                        String.valueOf(project.getId()),
                        "projectTitle",
                        project.getTitle(),
                        "username",
                        author.getUsername(),
                        "rating",
                        String.valueOf(request.rating())));
        return mapper.toReview(review);
    }

    @Transactional(readOnly = true)
    public List<ReviewDTO> forProject(Integer projectId) {
        Project project = projects.findById(projectId)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Project " + projectId + " not found"));
        return reviews.findByProjectOrderByCreatedAtAsc(project).stream()
                .map(mapper::toReview)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ReviewDTO> received(User user, Pageable pageable) {
        return reviews.findByTargetOrderByCreatedAtDesc(user, pageable).stream()
                .map(mapper::toReview)
                .toList();
    }

    /** Whether the author may review the project now: completed, a party to it, and not reviewed yet. */
    @Transactional(readOnly = true)
    public Eligibility canReview(Project project, User author) {
        if (project.getProjectStatus() != ProjectStatus.COMPLETED) {
            return Eligibility.refused(ErrorCode.PROJECT_WRONG_STATE);
        }
        if (targetFor(project, author) == null) {
            return Eligibility.refused(ErrorCode.FORBIDDEN);
        }
        return reviews.existsByProjectAndAuthor(project, author)
                ? Eligibility.refused(ErrorCode.REVIEW_DUPLICATE)
                : Eligibility.ok();
    }

    /** The other party of the project, or null when the author is not one of its two parties. */
    private static User targetFor(Project project, User author) {
        if (project.getClient() != null
                && Objects.equals(project.getClient().getId(), author.getId())
                && project.getFreelancer() != null) {
            return project.getFreelancer();
        }
        if (project.getFreelancer() != null
                && Objects.equals(project.getFreelancer().getId(), author.getId())) {
            return project.getClient();
        }
        return null;
    }

    private static ApiException duplicate() {
        return new ApiException(
                HttpStatus.CONFLICT, ErrorCode.REVIEW_DUPLICATE, "You have already reviewed this project");
    }
}
