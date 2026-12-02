package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.FeaturedReviewDTO;
import dit.hua.gr.backend.dto.FreelancerCardDTO;
import dit.hua.gr.backend.dto.FreelancerDetailDTO;
import dit.hua.gr.backend.dto.PortfolioItemDTO;
import dit.hua.gr.backend.dto.PublicReviewDTO;
import dit.hua.gr.backend.dto.ReviewDTO;
import dit.hua.gr.backend.model.Category;
import dit.hua.gr.backend.model.FreelancerProfile;
import dit.hua.gr.backend.model.PortfolioItem;
import dit.hua.gr.backend.model.Review;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.repository.PortfolioItemRepository;
import dit.hua.gr.backend.repository.ReviewRepository;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;

/** Builds the public DTOs. They never carry an email, a password or an internal user id. */
@Component
public class ProfileMapper {

    private static final int DETAIL_REVIEWS = 20;

    private final ReviewRepository reviews;
    private final PortfolioItemRepository portfolio;
    private final FreelancerProfileRepository profiles;

    public ProfileMapper(
            ReviewRepository reviews, PortfolioItemRepository portfolio, FreelancerProfileRepository profiles) {
        this.reviews = reviews;
        this.portfolio = portfolio;
        this.profiles = profiles;
    }

    /** {average, count} per user id. Users without reviews are absent. */
    private Map<Integer, double[]> ratings(Collection<User> users) {
        Map<Integer, double[]> out = new HashMap<>();
        if (users.isEmpty()) {
            return out;
        }
        for (Object[] row : reviews.statsFor(users)) {
            out.put((Integer) row[0], new double[] {((Number) row[1]).doubleValue(), ((Number) row[2]).longValue()});
        }
        return out;
    }

    public List<FreelancerCardDTO> toCards(List<FreelancerProfile> list) {
        Map<Integer, double[]> stats =
                ratings(list.stream().map(FreelancerProfile::getUser).toList());
        Map<Integer, String> covers = new HashMap<>();
        if (!list.isEmpty()) {
            // Newest first, so the first image seen per profile is its cover.
            for (PortfolioItem i : portfolio.findWithImageByProfiles(list)) {
                covers.putIfAbsent(i.getProfile().getId(), avatarUrl(i.getImageKey()));
            }
        }
        return list.stream()
                .map(p -> card(p, stats.get(p.getUser().getId()), covers.get(p.getId())))
                .toList();
    }

    private FreelancerCardDTO card(FreelancerProfile p, double[] stat, String cover) {
        return new FreelancerCardDTO(
                p.getUser().getUsername(),
                p.getDisplayName(),
                p.getTitle(),
                p.getCity(),
                p.getHourlyRate(),
                avatarUrl(p.getAvatarKey()),
                sorted(p.getSkills()),
                slugs(p),
                stat == null ? null : round(stat[0]),
                stat == null ? 0 : (long) stat[1],
                cover);
    }

    public FreelancerDetailDTO toDetail(FreelancerProfile p) {
        double[] stat = ratings(List.of(p.getUser())).get(p.getUser().getId());
        List<PortfolioItemDTO> items = portfolio.findByProfileOrderByCreatedAtDesc(p).stream()
                .map(this::toItem)
                .toList();
        List<PublicReviewDTO> received =
                reviews.findByTargetOrderByCreatedAtDesc(p.getUser(), PageRequest.of(0, DETAIL_REVIEWS)).stream()
                        .map(this::toPublicReview)
                        .toList();
        return new FreelancerDetailDTO(
                p.getUser().getUsername(),
                p.getDisplayName(),
                p.getTitle(),
                p.getCity(),
                p.getHourlyRate(),
                avatarUrl(p.getAvatarKey()),
                p.getBio(),
                sorted(p.getSkills()),
                slugs(p),
                stat == null ? null : round(stat[0]),
                stat == null ? 0 : (long) stat[1],
                items,
                received);
    }

    public PortfolioItemDTO toItem(PortfolioItem i) {
        FreelancerProfile p = i.getProfile();
        return new PortfolioItemDTO(
                i.getId(),
                i.getTitle(),
                i.getDescription(),
                avatarUrl(i.getImageKey()),
                sorted(i.getTags()),
                i.getCreatedAt(),
                p.getUser().getUsername(),
                p.getDisplayName(),
                p.getTitle(),
                avatarUrl(p.getAvatarKey()));
    }

    public ReviewDTO toReview(Review r) {
        return new ReviewDTO(
                r.getId(),
                r.getProject().getId(),
                r.getProject().getTitle(),
                r.getAuthor().getUsername(),
                displayName(r.getAuthor()),
                r.getTarget().getUsername(),
                r.getRating(),
                r.getComment(),
                r.getCreatedAt(),
                displayName(r.getTarget()));
    }

    public PublicReviewDTO toPublicReview(Review r) {
        return new PublicReviewDTO(
                r.getId(), displayName(r.getAuthor()), r.getRating(), r.getComment(), r.getCreatedAt());
    }

    public FeaturedReviewDTO toFeatured(Review r, FreelancerProfile p) {
        return new FeaturedReviewDTO(
                r.getId(),
                r.getRating(),
                r.getComment(),
                r.getCreatedAt(),
                displayName(r.getAuthor()),
                avatarUrl(r.getAuthor().getAvatarKey()),
                p.getUser().getUsername(),
                p.getDisplayName(),
                p.getTitle(),
                avatarUrl(p.getAvatarKey()));
    }

    /** The profile's display name when the user has one, otherwise the account's name or username. */
    private String displayName(User u) {
        return profiles.findByUser(u).map(FreelancerProfile::getDisplayName).orElseGet(u::publicName);
    }

    /** {@code public/img-x.jpg} becomes {@code /api/public/media/img-x.jpg}. */
    public static String avatarUrl(String key) {
        return key == null ? null : "/api/public/media/" + key.substring("public/".length());
    }

    public static double round(double v) {
        return Math.round(v * 10.0) / 10.0;
    }

    private static List<String> slugs(FreelancerProfile p) {
        return p.getCategories().stream().map(Category::getSlug).sorted().toList();
    }

    private static List<String> sorted(java.util.Set<String> set) {
        return set.stream().sorted(String.CASE_INSENSITIVE_ORDER).toList();
    }
}
