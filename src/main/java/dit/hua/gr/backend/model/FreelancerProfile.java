package dit.hua.gr.backend.model;

import dit.hua.gr.backend.util.NameKeys;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.Set;

/** The public face of a freelancer. One per user; created by the freelancer, never automatically. */
@Entity
@Table(name = "freelancer_profiles")
public class FreelancerProfile {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @OneToOne(optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(name = "display_name", nullable = false, length = 80)
    private String displayName;

    /** {@link NameKeys#of} the display name, kept in step on every write. */
    @Column(name = "display_name_key", nullable = false, length = NameKeys.MAX_LENGTH)
    private String displayNameKey;

    @Column(length = 120)
    private String title;

    @Column(length = 80)
    private String city;

    /** Hourly rate in euro. */
    @Column(name = "hourly_rate")
    private Double hourlyRate;

    @Column(columnDefinition = "text")
    private String bio;

    @Column(name = "avatar_key", length = 200)
    private String avatarKey;

    @ElementCollection
    @CollectionTable(name = "freelancer_skills", joinColumns = @JoinColumn(name = "profile_id"))
    @Column(name = "skill", length = 60)
    private Set<String> skills = new LinkedHashSet<>();

    @ManyToMany
    @JoinTable(
            name = "freelancer_profile_categories",
            joinColumns = @JoinColumn(name = "profile_id"),
            inverseJoinColumns = @JoinColumn(name = "category_id"))
    private Set<Category> categories = new LinkedHashSet<>();

    @OneToMany(mappedBy = "profile", cascade = CascadeType.REMOVE)
    private java.util.List<PortfolioItem> portfolio;

    @Column(name = "updated_at")
    private Instant updatedAt = Instant.now();

    @PrePersist
    @PreUpdate
    void touch() {
        updatedAt = Instant.now();
        displayNameKey = NameKeys.of(displayName);
    }

    public String getDisplayNameKey() {
        return displayNameKey;
    }

    public Integer getId() {
        return id;
    }

    public User getUser() {
        return user;
    }

    public void setUser(User user) {
        this.user = user;
    }

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getCity() {
        return city;
    }

    public void setCity(String city) {
        this.city = city;
    }

    public Double getHourlyRate() {
        return hourlyRate;
    }

    public void setHourlyRate(Double hourlyRate) {
        this.hourlyRate = hourlyRate;
    }

    public String getBio() {
        return bio;
    }

    public void setBio(String bio) {
        this.bio = bio;
    }

    public String getAvatarKey() {
        return avatarKey;
    }

    public void setAvatarKey(String avatarKey) {
        this.avatarKey = avatarKey;
    }

    public Set<String> getSkills() {
        return skills;
    }

    public void setSkills(Set<String> skills) {
        this.skills = skills;
    }

    public Set<Category> getCategories() {
        return categories;
    }

    public void setCategories(Set<Category> categories) {
        this.categories = categories;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
