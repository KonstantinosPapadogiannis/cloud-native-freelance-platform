package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.FreelancerDetailDTO;
import dit.hua.gr.backend.dto.PortfolioItemDTO;
import dit.hua.gr.backend.dto.PortfolioRequest;
import dit.hua.gr.backend.dto.ProfileRequest;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Category;
import dit.hua.gr.backend.model.FreelancerProfile;
import dit.hua.gr.backend.model.PortfolioItem;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.CategoryRepository;
import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.repository.PortfolioItemRepository;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/** A freelancer's own profile and portfolio. Every method acts on the caller's data only. */
@Service
public class ProfileService {

    private final FreelancerProfileRepository profiles;
    private final PortfolioItemRepository items;
    private final CategoryRepository categories;
    private final MinioService minio;
    private final ProfileMapper mapper;
    private final DisplayNames names;

    public ProfileService(
            FreelancerProfileRepository profiles,
            PortfolioItemRepository items,
            CategoryRepository categories,
            MinioService minio,
            ProfileMapper mapper,
            DisplayNames names) {
        this.profiles = profiles;
        this.items = items;
        this.categories = categories;
        this.minio = minio;
        this.mapper = mapper;
        this.names = names;
    }

    @Transactional(readOnly = true)
    public FreelancerDetailDTO get(User user) {
        return mapper.toDetail(require(user));
    }

    @Transactional
    public FreelancerDetailDTO upsert(User user, ProfileRequest r) {
        FreelancerProfile p = profiles.findByUser(user).orElseGet(() -> {
            FreelancerProfile created = new FreelancerProfile();
            created.setUser(user);
            return created;
        });
        p.setDisplayName(checkedName(user, p.getDisplayName(), r.displayName()));
        p.setTitle(blankToNull(r.title()));
        p.setCity(blankToNull(r.city()));
        p.setHourlyRate(r.hourlyRate());
        p.setBio(blankToNull(r.bio()));
        p.setSkills(clean(r.skills()));
        p.setCategories(resolveCategories(r.categories()));
        return mapper.toDetail(profiles.save(p));
    }

    /**
     * The new profile name in canonical form. A changed name must not pass for another account, because it is
     * shown on cards, reviews and in chat in place of the username. A name left exactly as it was is not checked again, so that
     * editing other fields never fails over a name that predates the check.
     */
    private String checkedName(User user, String current, String requested) {
        String name = DisplayNames.canonical(requested);
        if (name.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "Display name is required");
        }
        // Exact match only: a change of case alone is checked, since Java and SQL fold case differently.
        boolean changed = current == null || !name.equals(DisplayNames.canonical(current));
        if (changed && !name.equalsIgnoreCase(user.getUsername()) && names.takenByOther(user.getId(), name)) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.DISPLAY_NAME_TAKEN, "Another account uses this name");
        }
        return name;
    }

    @Transactional
    public FreelancerDetailDTO setAvatar(User user, MultipartFile file) {
        FreelancerProfile p = require(user);
        String old = p.getAvatarKey();
        p.setAvatarKey(minio.uploadPublicImage(file));
        profiles.save(p);
        deleteQuietly(old);
        return mapper.toDetail(p);
    }

    @Transactional
    public PortfolioItemDTO addItem(User user, PortfolioRequest r, MultipartFile image) {
        FreelancerProfile p = require(user);
        PortfolioItem item = new PortfolioItem();
        item.setProfile(p);
        apply(item, r, image);
        return mapper.toItem(items.save(item));
    }

    @Transactional
    public PortfolioItemDTO updateItem(User user, Integer id, PortfolioRequest r, MultipartFile image) {
        PortfolioItem item = ownItem(user, id);
        String old = item.getImageKey();
        apply(item, r, image);
        if (image != null && !image.isEmpty()) {
            deleteQuietly(old);
        }
        return mapper.toItem(items.save(item));
    }

    @Transactional
    public void deleteItem(User user, Integer id) {
        PortfolioItem item = ownItem(user, id);
        items.delete(item);
        deleteQuietly(item.getImageKey());
    }

    @Transactional(readOnly = true)
    public List<PortfolioItemDTO> items(User user) {
        return items.findByProfileOrderByCreatedAtDesc(require(user)).stream()
                .map(mapper::toItem)
                .toList();
    }

    private void apply(PortfolioItem item, PortfolioRequest r, MultipartFile image) {
        item.setTitle(r.title().trim());
        item.setDescription(blankToNull(r.description()));
        item.setTags(clean(r.tags()));
        if (image != null && !image.isEmpty()) {
            item.setImageKey(minio.uploadPublicImage(image));
        }
    }

    private PortfolioItem ownItem(User user, Integer id) {
        PortfolioItem item = items.findById(id)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Portfolio item " + id + " not found"));
        if (!Objects.equals(item.getProfile().getUser().getId(), user.getId())) {
            throw new ApiException(HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, "This portfolio item is not yours");
        }
        return item;
    }

    private FreelancerProfile require(User user) {
        return profiles.findByUser(user)
                .orElseThrow(() ->
                        new ApiException(HttpStatus.CONFLICT, ErrorCode.PROFILE_REQUIRED, "Create your profile first"));
    }

    private Set<Category> resolveCategories(Set<String> slugs) {
        if (slugs == null || slugs.isEmpty()) {
            return new LinkedHashSet<>();
        }
        List<Category> found = categories.findBySlugIn(slugs);
        if (found.size() != slugs.size()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, "Unknown category");
        }
        return new LinkedHashSet<>(found);
    }

    private static Set<String> clean(Set<String> values) {
        return values == null
                ? new LinkedHashSet<>()
                : values.stream()
                        .map(String::trim)
                        .filter(s -> !s.isEmpty())
                        .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private void deleteQuietly(String key) {
        if (key != null) {
            try {
                minio.deleteFile(key);
            } catch (RuntimeException ignored) {
                // An orphaned object is harmless; the database row is the source of truth.
            }
        }
    }
}
