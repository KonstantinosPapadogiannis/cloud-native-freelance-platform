package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.Category;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CategoryRepository extends JpaRepository<Category, Integer> {
    List<Category> findBySlugIn(Collection<String> slugs);

    List<Category> findAllByOrderByNameAsc();
}
