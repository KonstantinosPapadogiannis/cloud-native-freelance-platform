package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.CategoryDTO;
import dit.hua.gr.backend.dto.FeaturedReviewDTO;
import dit.hua.gr.backend.dto.FreelancerCardDTO;
import dit.hua.gr.backend.dto.FreelancerDetailDTO;
import dit.hua.gr.backend.dto.PageDTO;
import dit.hua.gr.backend.dto.PortfolioItemDTO;
import dit.hua.gr.backend.dto.PublicProjectDTO;
import dit.hua.gr.backend.dto.PublicStatsDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.FreelancerProfile;
import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.ProjectStatus;
import dit.hua.gr.backend.repository.CategoryRepository;
import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.repository.PortfolioItemRepository;
import dit.hua.gr.backend.repository.ProjectRepository;
import dit.hua.gr.backend.repository.ReviewRepository;
import java.util.List;
import java.util.Locale;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read-only data for the anonymous landing, talent and profile pages. */
@Service
@Transactional(readOnly = true)
public class PublicDirectoryService {

    static final int MAX_PAGE_SIZE = 50;
    static final int MAX_RECENT = 24;

    private final FreelancerProfileRepository profiles;
    private final PortfolioItemRepository portfolio;
    private final CategoryRepository categories;
    private final ReviewRepository reviews;
    private final ProjectRepository projects;
    private final ProfileMapper mapper;

    public PublicDirectoryService(
            FreelancerProfileRepository profiles,
            PortfolioItemRepository portfolio,
            CategoryRepository categories,
            ReviewRepository reviews,
            ProjectRepository projects,
            ProfileMapper mapper) {
        this.profiles = profiles;
        this.portfolio = portfolio;
        this.categories = categories;
        this.reviews = reviews;
        this.projects = projects;
        this.mapper = mapper;
    }

    public PageDTO<FreelancerCardDTO> search(String q, String category, String city, int page, int size) {
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorCode.VALIDATION_FAILED,
                    "page must be >= 0 and size between 1 and " + MAX_PAGE_SIZE);
        }
        Page<FreelancerProfile> result =
                profiles.search(norm(q), norm(category), norm(city), PageRequest.of(page, size));
        return new PageDTO<>(
                mapper.toCards(result.getContent()), page, size, result.getTotalElements(), result.getTotalPages());
    }

    public FreelancerDetailDTO detail(String username) {
        FreelancerProfile p = profiles.findByUserUsername(username)
                .filter(x -> x.getUser().isVerified())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Freelancer not found"));
        return mapper.toDetail(p);
    }

    public PageDTO<PublicProjectDTO> openProjects(int page, int size) {
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    ErrorCode.VALIDATION_FAILED,
                    "page must be >= 0 and size between 1 and " + MAX_PAGE_SIZE);
        }
        Page<Project> result = projects.findPageByStatus(ProjectStatus.APPROVED, PageRequest.of(page, size));
        List<PublicProjectDTO> items = result.getContent().stream()
                .map(p -> new PublicProjectDTO(
                        p.getId(),
                        p.getTitle(),
                        p.getDescription(),
                        p.getBudget(),
                        p.getDeadline(),
                        p.getCreated_at() == null
                                ? null
                                : p.getCreated_at()
                                        .atZone(java.time.ZoneId.systemDefault())
                                        .toInstant(),
                        ProfileMapper.avatarUrl(p.getImageKey())))
                .toList();
        return new PageDTO<>(items, page, size, result.getTotalElements(), result.getTotalPages());
    }

    public List<PortfolioItemDTO> recentPortfolio(int size) {
        if (size < 1 || size > MAX_RECENT) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "size must be between 1 and " + MAX_RECENT);
        }
        return portfolio.findRecentPublic(PageRequest.of(0, size)).stream()
                .map(mapper::toItem)
                .toList();
    }

    public List<FeaturedReviewDTO> featuredReviews(int size) {
        if (size < 1 || size > MAX_RECENT) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "size must be between 1 and " + MAX_RECENT);
        }
        return reviews.findFeatured(PageRequest.of(0, size)).stream()
                .map(row -> mapper.toFeatured((dit.hua.gr.backend.model.Review) row[0], (FreelancerProfile) row[1]))
                .toList();
    }

    public List<CategoryDTO> categories() {
        return categories.findAllByOrderByNameAsc().stream()
                .map(c ->
                        new CategoryDTO(c.getId(), c.getSlug(), c.getName(), profiles.countPublicInCategory(c.getId())))
                .toList();
    }

    public PublicStatsDTO stats() {
        long reviewCount = reviews.countFreelancerReviews();
        Double avg = reviewCount == 0 ? null : ProfileMapper.round(reviews.averageFreelancerRating());
        return new PublicStatsDTO(
                profiles.countPublic(), projects.countByProjectStatus(ProjectStatus.COMPLETED), reviewCount, avg);
    }

    private static String norm(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.ROOT);
    }
}
