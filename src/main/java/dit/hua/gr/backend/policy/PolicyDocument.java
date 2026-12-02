package dit.hua.gr.backend.policy;

import jakarta.persistence.*;

@Entity
@Table(name = "policy_document")
public class PolicyDocument {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String slug;

    @Column(nullable = false)
    private String title;

    protected PolicyDocument() {}

    public PolicyDocument(String slug, String title) {
        this.slug = slug;
        this.title = title;
    }

    public Long getId() {
        return id;
    }

    public String getSlug() {
        return slug;
    }

    public String getTitle() {
        return title;
    }
}
