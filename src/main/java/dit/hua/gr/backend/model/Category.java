package dit.hua.gr.backend.model;

import jakarta.persistence.*;

/** Reference data: a skill area freelancers can be listed under. */
@Entity
@Table(name = "categories")
public class Category {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(nullable = false, unique = true, length = 60)
    private String slug;

    @Column(nullable = false, length = 80)
    private String name;

    protected Category() {}

    public Category(String slug, String name) {
        this.slug = slug;
        this.name = name;
    }

    public Integer getId() {
        return id;
    }

    public String getSlug() {
        return slug;
    }

    public String getName() {
        return name;
    }
}
