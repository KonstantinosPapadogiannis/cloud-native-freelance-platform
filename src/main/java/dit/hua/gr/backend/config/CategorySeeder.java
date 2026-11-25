package dit.hua.gr.backend.config;

import dit.hua.gr.backend.model.Category;
import dit.hua.gr.backend.repository.CategoryRepository;
import java.util.List;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/** Reference data, inserted once when the table is empty. Never runs under the test profile. */
@Component
@Profile("!test")
public class CategorySeeder implements CommandLineRunner {

    private final CategoryRepository categories;

    public CategorySeeder(CategoryRepository categories) {
        this.categories = categories;
    }

    @Override
    public void run(String... args) {
        if (categories.count() > 0) {
            return;
        }
        categories.saveAll(List.of(
                new Category("web-development", "Ανάπτυξη web"),
                new Category("mobile-apps", "Εφαρμογές κινητών"),
                new Category("design", "Σχεδιασμός UI/UX"),
                new Category("graphics", "Γραφιστική και λογότυπα"),
                new Category("writing", "Γραφή και μετάφραση"),
                new Category("marketing", "Marketing και SEO"),
                new Category("video", "Βίντεο και animation"),
                new Category("data", "Δεδομένα και AI"),
                new Category("devops", "DevOps και cloud")));
    }
}
